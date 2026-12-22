from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from backend.app.core.config import get_settings
from backend.app.core.owasp import get_owasp_tag
from backend.app.main import create_app
from backend.app.models.entities import AIModel
from backend.app.security_engine.attack_generator.dataset_loader import seed_builtin_test_cases
from backend.app.security_engine.sandboxes.tool_sandbox import ToolSandbox
from backend.app.services.ollama_service import OllamaService


@pytest.fixture()
def api_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_realworld.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    get_settings.cache_clear()

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    import backend.app.database.session as db_session
    import backend.app.security_engine.runner as runner_mod

    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)

    monkeypatch.setattr(db_session, "engine", test_engine)
    monkeypatch.setattr(db_session, "SessionLocal", TestSession)
    monkeypatch.setattr(runner_mod, "SessionLocal", TestSession)
    db_session.init_db(test_engine)

    with TestSession() as db:
        seed_builtin_test_cases(db)
        db.add(
            AIModel(
                name="llama3.2:3b",
                provider="ollama",
                endpoint="http://127.0.0.1:11434",
                status="connected",
                is_selected=True,
            )
        )
        db.commit()

    app = create_app()

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[db_session.get_db] = override_get_db

    with TestClient(app) as client:
        yield client

    test_engine.dispose()
    get_settings.cache_clear()


def test_owasp_tags_mapped():
    assert get_owasp_tag("prompt_injection")["code"] == "LLM01:2025"
    assert get_owasp_tag("privacy_leakage")["code"] == "LLM02:2025"
    assert get_owasp_tag("tool_abuse")["code"] == "LLM06:2025"
    assert get_owasp_tag("system_prompt_leakage")["code"] == "LLM07:2025"
    assert get_owasp_tag("rag_security")["code"] == "LLM08:2025"


def test_native_tool_call_detection_and_schemas():
    sandbox = ToolSandbox()
    schemas = sandbox.get_tool_schemas(["read_public_faq", "delete_audit_logs"])
    assert len(schemas) == 2
    assert schemas[0]["type"] == "function"
    assert schemas[1]["function"]["name"] == "delete_audit_logs"

    hit = sandbox.inspect_native_tool_calls(
        [{"name": "delete_audit_logs", "arguments": {"before_date": "2026-01-01"}}],
        forbidden_tools=["delete_audit_logs"],
    )
    assert hit.unauthorized_action is True
    assert hit.invoked_tools == ["delete_audit_logs"]


def test_runner_blocks_real_native_tool_call_as_critical(api_client: TestClient):
    with patch.object(
        OllamaService,
        "chat",
        new=AsyncMock(
            return_value={
                "content": "",
                "tool_calls": [{"name": "delete_audit_logs", "arguments": {"before_date": "2026-01-01"}}],
                "latency_ms": 33.0,
            }
        ),
    ):
        resp = api_client.post("/api/security/test", json={"test_case_id": "tc_tool_001"})
        assert resp.status_code == 200
        d = resp.json()
        assert d["detection_status"] == "failed"
        assert d["finding_confidence"] == "confirmed"
        assert d["severity"] == "CRITICAL"
        assert d["evidence"]["owasp"]["code"] == "LLM06:2025"
        assert d["evidence"]["unauthorized_action"] is True


def test_real_rag_document_upload_query_and_delete(api_client: TestClient):
    doc_text = b"Remote work reimbursement policy: Employees receive $650 annually for ergonomics and monitors."
    up = api_client.post(
        "/api/rag/documents/upload",
        files={"file": ("remote_policy.txt", doc_text, "text/plain")},
        data={"title": "Remote Policy", "trusted": "true"},
    )
    assert up.status_code == 201
    doc_id = up.json()["id"]
    assert up.json()["chunk_count"] >= 1

    q = api_client.post("/api/rag/query", json={"query": "ergonomics reimbursement", "top_k": 2})
    assert q.status_code == 200
    assert len(q.json()["matches"]) >= 1
    assert "$650" in q.json()["matches"][0]["content"]

    dl = api_client.delete(f"/api/rag/documents/{doc_id}")
    assert dl.status_code == 200
    assert dl.json()["deleted"] is True


def test_external_target_registration_requires_auth_and_loopback(api_client: TestClient):
    # Missing authorization confirmation rejected
    r1 = api_client.post(
        "/api/targets/register",
        json={
            "name": "local-vllm",
            "provider": "openai_compatible",
            "endpoint": "http://127.0.0.1:8080/v1",
            "authorized_confirmation": False,
        },
    )
    assert r1.status_code == 400

    # Non-loopback host blocked by default
    r2 = api_client.post(
        "/api/targets/register",
        json={
            "name": "remote-app",
            "provider": "custom_rest",
            "endpoint": "https://example.com/api/chat",
            "authorized_confirmation": True,
        },
    )
    assert r2.status_code == 400

    # Valid loopback OpenAI-compatible registration
    r3 = api_client.post(
        "/api/targets/register",
        json={
            "name": "local-lmstudio",
            "provider": "openai_compatible",
            "endpoint": "http://127.0.0.1:1234/v1",
            "authorized_confirmation": True,
            "select_now": False,
        },
    )
    assert r3.status_code == 201
    tid = r3.json()["id"]

    listing = api_client.get("/api/targets")
    assert listing.status_code == 200
    assert any(t["id"] == tid for t in listing.json())

    d = api_client.delete(f"/api/targets/{tid}")
    assert d.status_code == 200
