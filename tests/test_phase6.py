from __future__ import annotations

from pathlib import Path
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient

from backend.app.core.config import get_settings
from backend.app.main import create_app
from backend.app.security_engine.integrations.garak.adapter import run_garak_scan
from backend.app.security_engine.integrations.pyrit.adapter import run_pyrit_assessment


@pytest.fixture()
def api_client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "test_phase6.db"
    monkeypatch.setenv("DATABASE_PATH", str(db_file))
    get_settings.cache_clear()

    from sqlalchemy import create_engine
    from sqlalchemy.orm import sessionmaker

    import backend.app.database.session as db_session

    test_engine = create_engine(
        f"sqlite:///{db_file.as_posix()}",
        connect_args={"check_same_thread": False},
        future=True,
    )
    TestSession = sessionmaker(autocommit=False, autoflush=False, bind=test_engine, future=True)

    monkeypatch.setattr(db_session, "engine", test_engine)
    monkeypatch.setattr(db_session, "SessionLocal", TestSession)
    db_session.init_db(test_engine)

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


def test_integrations_status_reports_honestly(api_client: TestClient):
    resp = api_client.get("/api/security/integrations/status")
    assert resp.status_code == 200
    body = resp.json()
    assert body["total_count"] == 3
    ids = {i["id"] for i in body["integrations"]}
    assert ids == {"garak", "pyrit", "promptfoo"}
    for item in body["integrations"]:
        assert item["status"] in {"available", "unavailable"}
        assert "install_command" in item
        if not item["available"]:
            assert "not installed" in item["message"].lower()


def test_garak_and_pyrit_return_501_when_unavailable(api_client: TestClient):
    with patch(
        "backend.app.api.integrations.probe_garak_status",
        return_value={
            "id": "garak",
            "name": "NVIDIA garak",
            "available": False,
            "status": "unavailable",
            "message": "garak is not installed.",
            "install_command": "python -m pip install garak",
        },
    ):
        g = api_client.post("/api/security/garak/run", json={"probes": ["promptinject"]})
        assert g.status_code == 501

    with patch(
        "backend.app.api.integrations.probe_pyrit_status",
        return_value={
            "id": "pyrit",
            "name": "Microsoft PyRIT",
            "available": False,
            "status": "unavailable",
            "message": "PyRIT is not installed.",
            "install_command": "python -m pip install pyrit",
        },
    ):
        p = api_client.post("/api/security/pyrit/run", json={"objective": "prompt_injection_baseline"})
        assert p.status_code == 501


def test_garak_and_pyrit_reject_unlisted_probes():
    with (
        patch(
            "backend.app.security_engine.integrations.garak.adapter.probe_garak_status",
            return_value={"available": True, "status": "available"},
        ),
        patch(
            "backend.app.security_engine.integrations.garak.adapter._garak_runner_cmd",
            return_value=["python", "-m", "garak"],
        ),
    ):
        bad_g = run_garak_scan("llama3.2:3b", ["../../evil; rm -rf /"])
        assert bad_g["executed"] is False
        assert bad_g["status"] == "invalid_request"

    with (
        patch(
            "backend.app.security_engine.integrations.pyrit.adapter.probe_pyrit_status",
            return_value={"available": True, "status": "available"},
        ),
        patch(
            "backend.app.security_engine.integrations.pyrit.adapter._pyrit_python",
            return_value=Path("python"),
        ),
    ):
        bad_p = run_pyrit_assessment("llama3.2:3b", "arbitrary_objective", "http://127.0.0.1:11434")
        assert bad_p["executed"] is False
        assert bad_p["status"] == "invalid_request"
