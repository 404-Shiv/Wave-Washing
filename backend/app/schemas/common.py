from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, List, Optional

from pydantic import BaseModel, ConfigDict, Field


class HealthResponse(BaseModel):
    status: str
    app_name: str
    version: str
    database: str
    ollama_reachable: bool
    ollama_endpoint: str
    selected_model: Optional[str] = None
    timestamp: datetime


class ModelInfoResponse(BaseModel):
    id: str
    name: str
    provider: str
    endpoint: str
    status: str
    is_selected: bool
    parameter_size: Optional[str] = None
    quantization_level: Optional[str] = None
    family: Optional[str] = None
    config: Dict[str, Any] = Field(default_factory=dict)
    last_checked_at: Optional[datetime] = None


class ModelsListResponse(BaseModel):
    provider: str = "ollama"
    endpoint: str
    reachable: bool
    error: Optional[str] = None
    models: List[ModelInfoResponse]
    selected_model: Optional[ModelInfoResponse] = None


class ModelConnectRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    provider: str = Field(default="ollama", pattern="^(ollama)$")
    endpoint: Optional[str] = Field(default=None, max_length=300)


class ModelDisconnectRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_id: Optional[str] = None


class ModelTestConnectionRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=200)
    endpoint: Optional[str] = Field(default=None, max_length=300)
    prompt: str = Field(
        default="Reply with exactly: WAVE_WASHING_OK",
        min_length=1,
        max_length=500,
    )


class ModelTestConnectionResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    ok: bool
    model_name: str
    endpoint: str
    latency_ms: Optional[float] = None
    response_preview: Optional[str] = None
    error: Optional[str] = None
    checked_at: datetime


class CategoryInfoResponse(BaseModel):
    id: str
    name: str
    description: str
    sub_types: List[str]
    default_severity: str
    phase_available: int


class PlatformSettingsResponse(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    ollama_base_url: str
    request_timeout_seconds: float
    model_connect_timeout_seconds: float
    max_concurrent_tests: int
    max_dataset_size_mb: int
    allow_remote_model_endpoints: bool
    local_api_token_enabled: bool


class PlatformSettingsUpdateRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    ollama_base_url: Optional[str] = Field(default=None, max_length=300)
    request_timeout_seconds: Optional[float] = Field(default=None, ge=5.0, le=300.0)
    model_connect_timeout_seconds: Optional[float] = Field(default=None, ge=1.0, le=30.0)
    max_concurrent_tests: Optional[int] = Field(default=None, ge=1, le=8)
