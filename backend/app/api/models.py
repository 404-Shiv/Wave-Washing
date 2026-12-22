from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.security import SecurityValidationError, validate_model_endpoint, verify_local_api_token
from backend.app.database.session import get_db
from backend.app.models.entities import AIModel
from backend.app.schemas.common import (
    ModelConnectRequest,
    ModelDisconnectRequest,
    ModelInfoResponse,
    ModelsListResponse,
    ModelTestConnectionRequest,
    ModelTestConnectionResponse,
)
from backend.app.services.ollama_service import OllamaError, OllamaService
from backend.app.services.settings_service import get_effective_settings

router = APIRouter(
    prefix="/api/models",
    tags=["models"],
    dependencies=[Depends(verify_local_api_token)],
)


def _to_response(model: AIModel) -> ModelInfoResponse:
    try:
        cfg = json.loads(model.config_json or "{}")
    except json.JSONDecodeError:
        cfg = {}
    return ModelInfoResponse(
        id=model.id,
        name=model.name,
        provider=model.provider,
        endpoint=model.endpoint,
        status=model.status,
        is_selected=model.is_selected,
        parameter_size=model.parameter_size,
        quantization_level=model.quantization_level,
        family=model.family,
        config=cfg,
        last_checked_at=model.last_checked_at,
    )


def _resolve_endpoint(requested: Optional[str], runtime_url: str) -> str:
    try:
        return validate_model_endpoint(requested or runtime_url)
    except SecurityValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc


@router.get("", response_model=ModelsListResponse)
async def list_models(db: Session = Depends(get_db)) -> ModelsListResponse:
    """Discover local Ollama models and synchronize them with SQLite."""
    runtime = get_effective_settings(db)
    endpoint = runtime["ollama_base_url"]
    reachable = False
    error_message: Optional[str] = None
    now = datetime.now(timezone.utc)

    try:
        service = OllamaService(base_url=endpoint)
        service.connect_timeout = runtime["model_connect_timeout_seconds"]
        discovered = await service.list_models()
        reachable = True

        for item in discovered:
            existing = (
                db.query(AIModel)
                .filter(
                    AIModel.name == item["name"],
                    AIModel.provider == "ollama",
                )
                .first()
            )
            config_payload = {
                "size_bytes": item.get("size_bytes"),
                "modified_at": item.get("modified_at"),
                "format": item.get("format"),
            }
            if existing is None:
                existing = AIModel(
                    name=item["name"],
                    provider="ollama",
                    endpoint=endpoint,
                    status="discovered",
                    is_selected=False,
                    parameter_size=item.get("parameter_size"),
                    quantization_level=item.get("quantization_level"),
                    family=item.get("family"),
                    config_json=json.dumps(config_payload),
                    last_checked_at=now,
                )
                db.add(existing)
            else:
                existing.endpoint = endpoint
                existing.parameter_size = item.get("parameter_size") or existing.parameter_size
                existing.quantization_level = item.get("quantization_level") or existing.quantization_level
                existing.family = item.get("family") or existing.family
                existing.config_json = json.dumps(config_payload)
                existing.last_checked_at = now
                if existing.status == "unreachable":
                    existing.status = "connected" if existing.is_selected else "discovered"
        db.commit()
    except (OllamaError, SecurityValidationError) as exc:
        error_message = str(exc)

    all_models = (
        db.query(AIModel)
        .filter(AIModel.provider == "ollama")
        .order_by(AIModel.is_selected.desc(), AIModel.name.asc())
        .all()
    )
    responses = [_to_response(m) for m in all_models]
    selected = next((m for m in responses if m.is_selected), None)

    return ModelsListResponse(
        provider="ollama",
        endpoint=endpoint,
        reachable=reachable,
        error=error_message,
        models=responses,
        selected_model=selected,
    )


@router.post("/connect", response_model=ModelInfoResponse)
async def connect_model(
    payload: ModelConnectRequest,
    db: Session = Depends(get_db),
) -> ModelInfoResponse:
    """Validate and select a local Ollama model as the active target."""
    runtime = get_effective_settings(db)
    endpoint = _resolve_endpoint(payload.endpoint, runtime["ollama_base_url"])

    try:
        service = OllamaService(base_url=endpoint)
        service.connect_timeout = runtime["model_connect_timeout_seconds"]
        details = await service.show_model(payload.name)
    except OllamaError as exc:
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail=str(exc),
        ) from exc

    # Deselect previously selected models so exactly one target is active
    db.query(AIModel).filter(AIModel.is_selected.is_(True)).update(
        {"is_selected": False, "status": "discovered"}
    )

    model = (
        db.query(AIModel)
        .filter(AIModel.name == payload.name, AIModel.provider == payload.provider)
        .first()
    )
    now = datetime.now(timezone.utc)
    config_payload = {
        "format": details.get("format"),
        "capabilities": details.get("capabilities", []),
        "parameters": details.get("parameters", ""),
    }

    if model is None:
        model = AIModel(
            name=payload.name,
            provider=payload.provider,
            endpoint=endpoint,
            status="connected",
            is_selected=True,
            parameter_size=details.get("parameter_size"),
            quantization_level=details.get("quantization_level"),
            family=details.get("family"),
            config_json=json.dumps(config_payload),
            last_checked_at=now,
        )
        db.add(model)
    else:
        model.endpoint = endpoint
        model.status = "connected"
        model.is_selected = True
        model.parameter_size = details.get("parameter_size") or model.parameter_size
        model.quantization_level = details.get("quantization_level") or model.quantization_level
        model.family = details.get("family") or model.family
        model.config_json = json.dumps(config_payload)
        model.last_checked_at = now

    db.commit()
    db.refresh(model)
    return _to_response(model)


@router.post("/disconnect")
async def disconnect_model(
    payload: ModelDisconnectRequest = ModelDisconnectRequest(),
    db: Session = Depends(get_db),
) -> dict:
    """Disconnect the selected model (or a specified model_id)."""
    query = db.query(AIModel)
    if payload.model_id:
        model = query.filter(AIModel.id == payload.model_id).first()
        if model is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Model not found.",
            )
        model.is_selected = False
        model.status = "disconnected"
        db.commit()
        return {"disconnected": True, "model_id": model.id, "model_name": model.name}

    selected = query.filter(AIModel.is_selected.is_(True)).all()
    names = [m.name for m in selected]
    for m in selected:
        m.is_selected = False
        m.status = "disconnected"
    db.commit()
    return {"disconnected": True, "models": names}


@router.post("/test-connection", response_model=ModelTestConnectionResponse)
async def test_model_connection(
    payload: ModelTestConnectionRequest,
    db: Session = Depends(get_db),
) -> ModelTestConnectionResponse:
    """Send a minimal connectivity probe to a local Ollama model."""
    runtime = get_effective_settings(db)
    endpoint = _resolve_endpoint(payload.endpoint, runtime["ollama_base_url"])
    now = datetime.now(timezone.utc)

    try:
        service = OllamaService(base_url=endpoint)
        service.connect_timeout = runtime["model_connect_timeout_seconds"]
        service.request_timeout = runtime["request_timeout_seconds"]
        result = await service.test_connection(
            model_name=payload.name,
            prompt=payload.prompt,
        )
        preview = (result["content"] or "")[:200]
        existing = db.query(AIModel).filter(AIModel.name == payload.name).first()
        if existing:
            existing.last_checked_at = now
            if existing.is_selected:
                existing.status = "connected"
            db.commit()

        return ModelTestConnectionResponse(
            ok=True,
            model_name=payload.name,
            endpoint=endpoint,
            latency_ms=result["latency_ms"],
            response_preview=preview,
            checked_at=now,
        )
    except OllamaError as exc:
        existing = db.query(AIModel).filter(AIModel.name == payload.name).first()
        if existing:
            existing.last_checked_at = now
            existing.status = "unreachable"
            db.commit()
        return ModelTestConnectionResponse(
            ok=False,
            model_name=payload.name,
            endpoint=endpoint,
            error=str(exc),
            checked_at=now,
        )
