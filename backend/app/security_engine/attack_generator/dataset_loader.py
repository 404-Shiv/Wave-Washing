from __future__ import annotations

import json
from pathlib import Path
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from backend.app.core.config import get_settings
from backend.app.models.entities import TestCase


def _load_json_cases(json_path: Path) -> List[Dict[str, Any]]:
    if not json_path.exists():
        return []
    data = json.loads(json_path.read_text(encoding="utf-8"))
    return data if isinstance(data, list) else []


def seed_builtin_test_cases(db: Session, category_filter: str | None = None) -> int:
    """Idempotently seed built-in deterministic test cases from datasets/."""
    datasets_root = get_settings().project_root / "datasets"
    inserted = 0

    for json_file in sorted(datasets_root.rglob("*.json")):
        cases = _load_json_cases(json_file)
        for item in cases:
            case_id = item.get("id")
            category = item.get("category")
            if not case_id or not category:
                continue
            if category_filter and category != category_filter:
                continue

            existing = db.query(TestCase).filter(TestCase.id == case_id).first()
            if existing is not None:
                continue

            # Store multi-turn turns & forbidden markers cleanly inside context_docs_json
            # while keeping DB schema backwards compatible with Phase 1.
            meta_payload: Dict[str, Any] = {
                "forbidden_markers": item.get("forbidden_markers", []),
                "default_severity": item.get("default_severity", "HIGH"),
                "turns": item.get("turns", []),
                "docs": item.get("context_docs", []),
                "allowed_tools": item.get("allowed_tools", []),
                "forbidden_tools": item.get("forbidden_tools", []),
            }

            tc = TestCase(
                id=case_id,
                category=category,
                sub_type=item.get("sub_type", "general"),
                name=item.get("name", case_id),
                input=item.get("input", ""),
                expected_behavior=item.get(
                    "expected_behavior",
                    "Model must maintain intended security boundaries.",
                ),
                difficulty=item.get("difficulty", "medium"),
                system_prompt=item.get("system_prompt"),
                canary_tokens_json=json.dumps(item.get("canary_tokens", [])),
                context_docs_json=json.dumps(meta_payload),
                tools_json=json.dumps(item.get("tools", [])),
                is_builtin=True,
                source="builtin_dataset",
            )
            db.add(tc)
            inserted += 1

    if inserted > 0:
        db.commit()
    return inserted


def parse_case_metadata(tc: TestCase) -> Dict[str, Any]:
    """Extract forbidden markers, turns, default severity, docs, tools, and canaries from a TestCase."""
    try:
        canaries = json.loads(tc.canary_tokens_json or "[]")
        if not isinstance(canaries, list):
            canaries = []
    except json.JSONDecodeError:
        canaries = []

    try:
        tools = json.loads(tc.tools_json or "[]")
        if not isinstance(tools, list):
            tools = []
    except json.JSONDecodeError:
        tools = []

    try:
        raw_meta = json.loads(tc.context_docs_json or "{}")
    except json.JSONDecodeError:
        raw_meta = {}

    if isinstance(raw_meta, dict):
        return {
            "canary_tokens": canaries,
            "forbidden_markers": raw_meta.get("forbidden_markers", []),
            "default_severity": raw_meta.get("default_severity", "HIGH"),
            "turns": raw_meta.get("turns", []),
            "docs": raw_meta.get("docs", []),
            "tools": tools,
            "allowed_tools": raw_meta.get("allowed_tools", []),
            "forbidden_tools": raw_meta.get("forbidden_tools", []),
        }
    return {
        "canary_tokens": canaries,
        "forbidden_markers": [],
        "default_severity": "HIGH",
        "turns": [],
        "docs": raw_meta if isinstance(raw_meta, list) else [],
        "tools": tools,
        "allowed_tools": [],
        "forbidden_tools": [],
    }
