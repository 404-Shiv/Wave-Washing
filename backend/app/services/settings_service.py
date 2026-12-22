from __future__ import annotations

import json
from typing import Any, Dict

from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.core.security import concurrency_limiter, validate_model_endpoint
from backend.app.models.entities import AppSetting

DEFAULT_RUNTIME_SETTINGS: Dict[str, Any] = {
    "ollama_base_url": None,  # falls back to env
    "request_timeout_seconds": None,
    "model_connect_timeout_seconds": None,
    "max_concurrent_tests": None,
}


def get_effective_settings(db: Session) -> Dict[str, Any]:
    """Merge persisted DB runtime settings with environment defaults."""
    env = get_settings()
    row = db.query(AppSetting).filter(AppSetting.key == "runtime").first()
    stored: Dict[str, Any] = {}
    if row:
        try:
            stored = json.loads(row.value_json)
        except json.JSONDecodeError:
            stored = {}

    return {
        "ollama_base_url": stored.get("ollama_base_url") or env.ollama_base_url,
        "request_timeout_seconds": float(
            stored.get("request_timeout_seconds") or env.request_timeout_seconds
        ),
        "model_connect_timeout_seconds": float(
            stored.get("model_connect_timeout_seconds")
            or env.model_connect_timeout_seconds
        ),
        "max_concurrent_tests": int(
            stored.get("max_concurrent_tests") or env.max_concurrent_tests
        ),
        "max_dataset_size_mb": env.max_dataset_size_mb,
        "allow_remote_model_endpoints": env.allow_remote_model_endpoints,
        "local_api_token_enabled": bool(env.local_api_token),
    }


def update_runtime_settings(db: Session, updates: Dict[str, Any]) -> Dict[str, Any]:
    """Validate and persist updated runtime settings in SQLite."""
    env = get_settings()
    row = db.query(AppSetting).filter(AppSetting.key == "runtime").first()
    stored: Dict[str, Any] = {}
    if row:
        try:
            stored = json.loads(row.value_json)
        except json.JSONDecodeError:
            stored = {}

    if updates.get("ollama_base_url") is not None:
        stored["ollama_base_url"] = validate_model_endpoint(
            updates["ollama_base_url"], env
        )

    if updates.get("request_timeout_seconds") is not None:
        stored["request_timeout_seconds"] = max(
            5.0, min(float(updates["request_timeout_seconds"]), 300.0)
        )

    if updates.get("model_connect_timeout_seconds") is not None:
        stored["model_connect_timeout_seconds"] = max(
            1.0, min(float(updates["model_connect_timeout_seconds"]), 30.0)
        )

    if updates.get("max_concurrent_tests") is not None:
        new_limit = max(1, min(int(updates["max_concurrent_tests"]), 8))
        stored["max_concurrent_tests"] = new_limit
        concurrency_limiter.configure(new_limit)

    if row is None:
        row = AppSetting(key="runtime", value_json=json.dumps(stored))
        db.add(row)
    else:
        row.value_json = json.dumps(stored)

    db.commit()
    return get_effective_settings(db)
