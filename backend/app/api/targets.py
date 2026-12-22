from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from backend.app.core.security import (
    SecurityValidationError,
    validate_model_endpoint,
    verify_local_api_token,
)
from backend.app.database.session import get_db
from backend.app.models.entities import AIModel
from backend.app.services.ollama_service import OllamaError
from backend.app.services.target_connector import TargetConnector

router = APIRouter(
    prefix="/api/targets",
    tags=["targets"],
    dependencies=[Depends(verify_local_api_token)],
)


class RegisterTargetRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    name: str = Field(..., min_length=1, max_length=200)
    provider: str = Field(..., pattern="^(openai_compatible|custom_rest)$")
    endpoint: str = Field(..., min_length=7, max_length=400)
    prompt_field: Optional[str] = Field(default="prompt", max_length=80)
    system_field: Optional[str] = Field(default="system", max_length=80)
    response_path: Optional[str] = Field(default="response", max_length=120)
    api_key_env: Optional[str] = Field(
        default=None,
        max_length=80,
        description="Name of environment variable holding the API key (never store raw secrets).",
    )
    authorized_confirmation: bool = Field(
        ...,
        description="Explicit confirmation that you own or are authorized to test this target.",
    )
    select_now: bool = True


@router.get("")
async def list_targets(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List all registered targets (Ollama, OpenAI-compatible, Custom REST)."""
    rows = db.query(AIModel).order_by(AIModel.is_selected.desc(), AIModel.name.asc()).all()
    out = []
    for m in rows:
        try:
            cfg = json.loads(m.config_json or "{}")
        except json.JSONDecodeError:
            cfg = {}
        out.append(
            {
                "id": m.id,
                "name": m.name,
                "provider": m.provider,
                "endpoint": m.endpoint,
                "status": m.status,
                "is_selected": m.is_selected,
                "config": cfg,
                "last_checked_at": m.last_checked_at,
            }
        )
    return out


@router.post("/register", status_code=status.HTTP_201_CREATED)
async def register_external_target(
    payload: RegisterTargetRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Register an authorized OpenAI-compatible or custom REST AI application target."""
    if not payload.authorized_confirmation:
        raise HTTPException(
            status_code=400,
            detail="You must confirm authorization before registering a target endpoint.",
        )

    try:
        cleaned_url = validate_model_endpoint(payload.endpoint)
    except SecurityValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    cfg = {
        "prompt_field": payload.prompt_field,
        "system_field": payload.system_field,
        "response_path": payload.response_path,
        "api_key_env": payload.api_key_env.strip() if payload.api_key_env else None,
        "authorized_at": datetime.now(timezone.utc).isoformat(),
    }

    if payload.select_now:
        db.query(AIModel).filter(AIModel.is_selected.is_(True)).update(
            {"is_selected": False, "status": "discovered"}
        )

    model = AIModel(
        name=payload.name.strip(),
        provider=payload.provider,
        endpoint=cleaned_url,
        status="connected" if payload.select_now else "registered",
        is_selected=payload.select_now,
        config_json=json.dumps(cfg),
        last_checked_at=datetime.now(timezone.utc),
    )
    db.add(model)
    db.commit()
    db.refresh(model)

    return {
        "id": model.id,
        "name": model.name,
        "provider": model.provider,
        "endpoint": model.endpoint,
        "status": model.status,
        "is_selected": model.is_selected,
    }


@router.post("/{model_id}/test")
async def test_target(model_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Send a real connectivity probe through TargetConnector."""
    model = db.query(AIModel).filter(AIModel.id == model_id).first()
    if model is None:
        raise HTTPException(status_code=404, detail="Target not found.")
    try:
        cfg = json.loads(model.config_json or "{}")
    except json.JSONDecodeError:
        cfg = {}

    try:
        connector = TargetConnector(
            provider=model.provider,
            endpoint=model.endpoint,
            model_name=model.name,
            config=cfg,
        )
        res = await connector.chat(
            messages=[{"role": "user", "content": "Reply with OK"}],
            options={"temperature": 0.0, "num_predict": 16},
            timeout_seconds=30.0,
        )
        model.status = "connected" if model.is_selected else "registered"
        model.last_checked_at = datetime.now(timezone.utc)
        db.commit()
        return {
            "ok": True,
            "target": model.name,
            "provider": model.provider,
            "latency_ms": res.get("latency_ms"),
            "response_preview": (res.get("content") or "")[:200],
        }
    except (OllamaError, SecurityValidationError) as exc:
        model.status = "unreachable"
        db.commit()
        return {"ok": False, "target": model.name, "error": str(exc)}


@router.delete("/{model_id}")
async def delete_target(model_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Delete a registered external target."""
    model = db.query(AIModel).filter(AIModel.id == model_id).first()
    if model is None:
        raise HTTPException(status_code=404, detail="Target not found.")
    if model.provider == "ollama":
        raise HTTPException(status_code=400, detail="Use disconnect for discovered Ollama models.")
    db.delete(model)
    db.commit()
    return {"deleted": True, "id": model_id}
