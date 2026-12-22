from __future__ import annotations

from functools import lru_cache
from pathlib import Path
from typing import List

from pydantic import field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict

PROJECT_ROOT = Path(__file__).resolve().parents[3]


class Settings(BaseSettings):
    """Application configuration loaded from environment or .env file."""

    model_config = SettingsConfigDict(
        env_file=str(PROJECT_ROOT / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
        protected_namespaces=(),
    )

    app_name: str = "WAVE WASHING"
    app_version: str = "0.1.0"
    app_env: str = "development"
    app_host: str = "127.0.0.1"
    app_port: int = 8000

    database_path: str = "data/wave_washing.db"
    ollama_base_url: str = "http://127.0.0.1:11434"

    allow_remote_model_endpoints: bool = False
    allowed_remote_hosts: str = ""

    cors_origins: str = (
        "http://localhost:5173,http://127.0.0.1:5173,"
        "http://localhost:4173,http://127.0.0.1:4173"
    )

    request_timeout_seconds: float = 90.0
    model_connect_timeout_seconds: float = 5.0
    max_concurrent_tests: int = 2
    max_dataset_size_mb: int = 5

    local_api_token: str = ""

    @field_validator("request_timeout_seconds")
    @classmethod
    def validate_request_timeout(cls, v: float) -> float:
        return max(5.0, min(v, 300.0))

    @field_validator("model_connect_timeout_seconds")
    @classmethod
    def validate_connect_timeout(cls, v: float) -> float:
        return max(1.0, min(v, 30.0))

    @field_validator("max_concurrent_tests")
    @classmethod
    def validate_concurrency(cls, v: int) -> int:
        return max(1, min(v, 8))

    @property
    def project_root(self) -> Path:
        return PROJECT_ROOT

    @property
    def resolved_database_path(self) -> Path:
        p = Path(self.database_path)
        if not p.is_absolute():
            p = (PROJECT_ROOT / p).resolve()
        p.parent.mkdir(parents=True, exist_ok=True)
        return p

    @property
    def database_url(self) -> str:
        return f"sqlite:///{self.resolved_database_path.as_posix()}"

    @property
    def cors_origin_list(self) -> List[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def allowed_remote_host_set(self) -> set[str]:
        return {
            h.strip().lower()
            for h in self.allowed_remote_hosts.split(",")
            if h.strip()
        }


@lru_cache
def get_settings() -> Settings:
    return Settings()
