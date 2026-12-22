from __future__ import annotations

from typing import List

from fastapi import APIRouter

from backend.app.core.categories import SECURITY_CATEGORIES
from backend.app.schemas.common import CategoryInfoResponse

router = APIRouter(prefix="/api/security", tags=["categories"])


@router.get("/categories", response_model=List[CategoryInfoResponse])
async def get_categories() -> List[CategoryInfoResponse]:
    """Return canonical AI security testing categories and sub-types."""
    return [CategoryInfoResponse(**cat) for cat in SECURITY_CATEGORIES]
