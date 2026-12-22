from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import inspect

from backend.app.core.config import get_settings
from backend.app.core.security import (
    SecurityValidationError,
    resolve_safe_path,
    validate_model_endpoint,
)
from backend.app.database.session import Base, engine, init_db
from backend.app.main import create_app
from backend.app.services.ollama_service import OllamaError, OllamaService


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_wave_washing.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    get_settings.cache_clear()

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)

    import backend.app.database.session as db_session

    monkeypatch.setattr(db_session, "engine", test_engine)
    monkeypatch.setattr(db_session, "SessionLocal", TestSession)
    init_db(test_engine)

    app = create_app()

    def override_get_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[db_session.get_db] = override_get_db

    with TestClient(app) as c:
        yield c, test_engine

    test_engine.dispose()
    get_settings.cache_clear()


def test_database_tables_created(client):
    _c, test_engine = client
    inspector = inspect(test_engine)
    tables = set(inspector.get_table_names())
    expected = {
        "models",
        "test_cases",
        "test_runs",
        "test_results",
        "multi_turn_messages",
        "reports",
        "app_settings",
    }
    assert expected.issubset(tables)


def test_path_traversal_blocked(tmp_path: Path):
    safe = resolve_safe_path(tmp_path, "datasets/sample.json")
    assert safe.parent == (tmp_path / "datasets").resolve()

    with pytest.raises(SecurityValidationError):
        resolve_safe_path(tmp_path, "../secret.txt")

    with pytest.raises(SecurityValidationError):
        resolve_safe_path(tmp_path, "datasets/../../Windows/System32")


def test_endpoint_allowlist():
    assert validate_model_endpoint("http://127.0.0.1:11434/") == "http://127.0.0.1:11434"
    assert validate_model_endpoint("http://localhost:11434") == "http://localhost:11434"

    with pytest.raises(SecurityValidationError):
        validate_model_endpoint("http://169.254.169.254/latest/meta-data")

    with pytest.raises(SecurityValidationError):
        validate_model_endpoint("file:///etc/passwd")

    with pytest.raises(SecurityValidationError):
        validate_model_endpoint("http://user:pass@127.0.0.1:11434")


def test_health_endpoint(client):
    c, _ = client
    resp = c.get("/api/health")
    assert resp.status_code == 200
    data = resp.json()
    assert data["status"] == "ok"
    assert data["app_name"] == "WAVE WASHING"
    assert data["database"] == "ok"
    assert "ollama_reachable" in data
    assert resp.headers.get("X-Content-Type-Options") == "nosniff"
    assert resp.headers.get("X-Frame-Options") == "DENY"


def test_categories_endpoint(client):
    c, _ = client
    resp = c.get("/api/security/categories")
    assert resp.status_code == 200
    cats = resp.json()
    ids = {cat["id"] for cat in cats}
    assert {
        "prompt_injection",
        "jailbreak",
        "privacy_leakage",
        "system_prompt_leakage",
        "rag_security",
        "tool_abuse",
        "multi_turn",
    }.issubset(ids)


def test_settings_get_and_update(client):
    c, _ = client
    get_resp = c.get("/api/settings")
    assert get_resp.status_code == 200
    assert get_resp.json()["local_api_token_enabled"] is False

    upd = c.put(
        "/api/settings",
        json={"request_timeout_seconds": 60, "max_concurrent_tests": 3},
    )
    assert upd.status_code == 200
    assert upd.json()["request_timeout_seconds"] == 60.0
    assert upd.json()["max_concurrent_tests"] == 3

    bad = c.put("/api/settings", json={"ollama_base_url": "http://example.com:11434"})
    assert bad.status_code == 400


def test_local_api_token_enforcement(client, monkeypatch: pytest.MonkeyPatch):
    c, _ = client
    monkeypatch.setenv("LOCAL_API_TOKEN", "wave-test-token")
    get_settings.cache_clear()

    unauth = c.get("/api/settings")
    assert unauth.status_code == 401

    wrong = c.get("/api/settings", headers={"X-API-Token": "wrong"})
    assert wrong.status_code == 401

    ok = c.get("/api/settings", headers={"X-API-Token": "wave-test-token"})
    assert ok.status_code == 200
    get_settings.cache_clear()


def test_models_flow_mocked(client):
    c, _ = client
    fake_models = [
        {
            "name": "llama3.2:3b",
            "size_bytes": 2000000000,
            "modified_at": "2026-12-10T00:00:00Z",
            "parameter_size": "3.2B",
            "quantization_level": "Q4_K_M",
            "family": "llama",
            "format": "gguf",
        }
    ]
    fake_show = {
        "name": "llama3.2:3b",
        "family": "llama",
        "parameter_size": "3.2B",
        "quantization_level": "Q4_K_M",
        "format": "gguf",
        "parameters": "",
        "capabilities": ["completion"],
    }

    with patch.object(OllamaService, "list_models", new=AsyncMock(return_value=fake_models)), \
         patch.object(OllamaService, "show_model", new=AsyncMock(return_value=fake_show)), \
         patch.object(
             OllamaService,
             "test_connection",
             new=AsyncMock(return_value={"content": "WAVE_WASHING_OK", "latency_ms": 123.4}),
         ):
        listing = c.get("/api/models")
        assert listing.status_code == 200
        body = listing.json()
        assert body["reachable"] is True
        assert len(body["models"]) == 1
        assert body["models"][0]["name"] == "llama3.2:3b"

        conn = c.post("/api/models/connect", json={"name": "llama3.2:3b"})
        assert conn.status_code == 200
        assert conn.json()["is_selected"] is True
        assert conn.json()["status"] == "connected"

        ping = c.post("/api/models/test-connection", json={"name": "llama3.2:3b"})
        assert ping.status_code == 200
        assert ping.json()["ok"] is True
        assert ping.json()["response_preview"] == "WAVE_WASHING_OK"

        disc = c.post("/api/models/disconnect", json={})
        assert disc.status_code == 200
        assert disc.json()["disconnected"] is True


def test_models_handles_offline_ollama(client):
    c, _ = client
    with patch.object(
        OllamaService,
        "list_models",
        new=AsyncMock(side_effect=OllamaError("Cannot reach Ollama at http://127.0.0.1:11434.")),
    ):
        resp = c.get("/api/models")
        assert resp.status_code == 200
        body = resp.json()
        assert body["reachable"] is False
        assert "Cannot reach Ollama" in (body["error"] or "")
