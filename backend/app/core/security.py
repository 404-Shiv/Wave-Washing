from __future__ import annotations

import asyncio
import hmac
from pathlib import Path
from typing import Optional
from urllib.parse import urlparse

from fastapi import Header, HTTPException, status

from backend.app.core.config import Settings, get_settings

LOOPBACK_HOSTS = {"127.0.0.1", "localhost", "::1"}


class SecurityValidationError(ValueError):
    """Raised when an input violates platform security boundaries."""


def resolve_safe_path(base_dir: Path, user_path: str) -> Path:
    """Resolve a relative path strictly inside base_dir, preventing traversal."""
    if not user_path or "\x00" in user_path:
        raise SecurityValidationError("Invalid path input.")

    candidate = (base_dir / user_path).resolve()
    base_resolved = base_dir.resolve()

    try:
        candidate.relative_to(base_resolved)
    except ValueError as exc:
        raise SecurityValidationError(
            "Access outside the permitted directory is blocked."
        ) from exc

    return candidate


def validate_model_endpoint(
    endpoint: str, settings: Optional[Settings] = None
) -> str:
    """Validate that a model endpoint URL uses http(s) and points to an authorized host."""
    cfg = settings or get_settings()
    if not endpoint or not isinstance(endpoint, str):
        raise SecurityValidationError("Model endpoint must be a non-empty URL.")

    cleaned = endpoint.strip().rstrip("/")
    parsed = urlparse(cleaned)

    if parsed.scheme not in {"http", "https"}:
        raise SecurityValidationError("Model endpoint must use http or https scheme.")

    if not parsed.hostname:
        raise SecurityValidationError("Model endpoint must include a valid hostname.")

    if parsed.username or parsed.password:
        raise SecurityValidationError(
            "Embedded credentials in model endpoint URLs are not permitted."
        )

    host = parsed.hostname.lower()
    is_loopback = host in LOOPBACK_HOSTS
    is_allowed_remote = (
        cfg.allow_remote_model_endpoints and host in cfg.allowed_remote_host_set
    )

    if not is_loopback and not is_allowed_remote:
        raise SecurityValidationError(
            "Only loopback model endpoints (localhost/127.0.0.1/::1) are permitted by default. "
            "Remote endpoints require explicit authorization in environment configuration."
        )

    return cleaned


def sanitize_error_message(error: Exception) -> str:
    """Return a concise, safe error message without internal tracebacks."""
    msg = str(error).strip()
    if len(msg) > 300:
        msg = msg[:297] + "..."
    return msg or error.__class__.__name__


async def verify_local_api_token(
    x_api_token: Optional[str] = Header(default=None, alias="X-API-Token"),
) -> None:
    """Enforce optional X-API-Token header when LOCAL_API_TOKEN is configured."""
    cfg = get_settings()
    if not cfg.local_api_token:
        return

    if not x_api_token or not hmac.compare_digest(x_api_token, cfg.local_api_token):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid or missing local API token.",
        )


class ConcurrencyLimiter:
    """Bounded async semaphore limiting simultaneous model evaluations."""

    def __init__(self, limit: int) -> None:
        self._limit = max(1, limit)
        self._semaphore = asyncio.Semaphore(self._limit)

    @property
    def limit(self) -> int:
        return self._limit

    def configure(self, new_limit: int) -> None:
        clamped = max(1, min(new_limit, 8))
        if clamped != self._limit:
            self._limit = clamped
            self._semaphore = asyncio.Semaphore(self._limit)

    @property
    def semaphore(self) -> asyncio.Semaphore:
        return self._semaphore


concurrency_limiter = ConcurrencyLimiter(get_settings().max_concurrent_tests)
