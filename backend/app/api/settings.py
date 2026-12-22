from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from backend.app.core.security import SecurityValidationError, verify_local_api_token
from backend.app.database.session import get_db
from backend.app.schemas.common import (
    PlatformSettingsResponse,
    PlatformSettingsUpdateRequest,
)
from backend.app.services.settings_service import (
    get_effective_settings,
    update_runtime_settings,
)

router = APIRouter(
    prefix="/api/settings",
    tags=["settings"],
    dependencies=[Depends(verify_local_api_token)],
)


@router.get("", response_model=PlatformSettingsResponse)
async def read_settings(db: Session = Depends(get_db)) -> PlatformSettingsResponse:
    """Return current safe runtime settings (never exposes secrets)."""
    return PlatformSettingsResponse(**get_effective_settings(db))


@router.put("", response_model=PlatformSettingsResponse)
async def save_settings(
    payload: PlatformSettingsUpdateRequest,
    db: Session = Depends(get_db),
) -> PlatformSettingsResponse:
    """Update runtime settings such as Ollama loopback URL, timeouts, and concurrency."""
    try:
        updated = update_runtime_settings(db, payload.model_dump(exclude_none=True))
    except SecurityValidationError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=str(exc),
        ) from exc
    return PlatformSettingsResponse(**updated)
