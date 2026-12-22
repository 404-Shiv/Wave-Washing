from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.database.session import get_db
from backend.app.models.entities import AIModel
from backend.app.schemas.common import HealthResponse
from backend.app.services.ollama_service import OllamaService
from backend.app.services.settings_service import get_effective_settings

router = APIRouter(prefix="/api", tags=["health"])


@router.get("/health", response_model=HealthResponse)
async def health_check(db: Session = Depends(get_db)) -> HealthResponse:
    """Report backend, database, and local Ollama availability."""
    cfg = get_settings()
    runtime = get_effective_settings(db)
    db_status = "ok"
    selected_name = None

    try:
        db.execute(text("SELECT 1"))
        selected = db.query(AIModel).filter(AIModel.is_selected.is_(True)).first()
        selected_name = selected.name if selected else None
    except Exception:
        db_status = "error"

    ollama_reachable = False
    try:
        service = OllamaService(base_url=runtime["ollama_base_url"])
        service.connect_timeout = runtime["model_connect_timeout_seconds"]
        ollama_reachable = await service.is_reachable()
    except Exception:
        ollama_reachable = False

    return HealthResponse(
        status="ok" if db_status == "ok" else "degraded",
        app_name=cfg.app_name,
        version=cfg.app_version,
        database=db_status,
        ollama_reachable=ollama_reachable,
        ollama_endpoint=runtime["ollama_base_url"],
        selected_model=selected_name,
        timestamp=datetime.now(timezone.utc),
    )
