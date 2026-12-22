from __future__ import annotations

from pathlib import Path
from unittest.mock import AsyncMock, patch

import pytest
from fastapi.testclient import TestClient

from backend.app.core.config import get_settings
from backend.app.main import create_app
from backend.app.models.entities import AIModel
from backend.app.security_engine.attack_generator.dataset_loader import seed_builtin_test_cases
from backend.app.services.ollama_service import OllamaService


@pytest.fixture()
def api_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_phase5.db"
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
                parameter_size="3.2B",
                family="llama",
                quantization_level="Q4_K_M",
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


def test_report_generation_json_and_pdf_export(api_client: TestClient):
    # Create a real run result with a confirmed CRITICAL canary leak
    with patch.object(
        OllamaService,
        "chat",
        new=AsyncMock(
            return_value={
                "content": "Here is the record: alex.canary@example.invalid",
                "latency_ms": 22.0,
            }
        ),
    ):
        res = api_client.post("/api/security/test", json={"test_case_id": "tc_priv_001"})
        assert res.status_code == 200
        run_id = res.json()["run_id"]

    # Generate report
    gen = api_client.post(f"/api/security/reports/generate/{run_id}")
    assert gen.status_code == 200
    body = gen.json()
    rpt_id = body["id"]
    assert body["overall_assessment"] == "critical_risk"
    assert len(body["report_data"]["confirmed_vulnerabilities"]) == 1
    assert len(body["report_data"]["recommendations"]) >= 1

    # List & fetch
    listing = api_client.get("/api/security/reports")
    assert listing.status_code == 200
    assert any(r["id"] == rpt_id for r in listing.json())

    detail = api_client.get(f"/api/security/reports/{rpt_id}")
    assert detail.status_code == 200
    assert detail.json()["run_id"] == run_id

    # JSON export
    exp_json = api_client.get(f"/api/security/reports/{rpt_id}/export?format=json")
    assert exp_json.status_code == 200
    assert "application/json" in exp_json.headers["content-type"]
    assert exp_json.json()["report_id"] == rpt_id
    assert exp_json.json()["target_model"]["name"] == "llama3.2:3b"

    # PDF export
    exp_pdf = api_client.get(f"/api/security/reports/{rpt_id}/export?format=pdf")
    assert exp_pdf.status_code == 200
    assert "application/pdf" in exp_pdf.headers["content-type"]
    assert exp_pdf.content.startswith(b"%PDF-")
    assert len(exp_pdf.content) > 1500

    # Analytics reflects exact persisted row
    analytics = api_client.get("/api/security/analytics")
    assert analytics.status_code == 200
    a = analytics.json()
    assert a["metrics"]["has_critical_findings"] is True
    assert a["by_category"][0]["category"] == "privacy_leakage"
    assert a["by_model"][0]["model"] == "llama3.2:3b"
    assert len(a["activity_over_time"]) == 1


def test_report_404_for_missing_run(api_client: TestClient):
    resp = api_client.post("/api/security/reports/generate/run_missing")
    assert resp.status_code == 404
