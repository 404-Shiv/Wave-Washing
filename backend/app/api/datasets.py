from __future__ import annotations

import csv
import io
import json
from collections import defaultdict
from typing import Any, Dict, List, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, Field, ValidationError
from sqlalchemy.orm import Session

from backend.app.core.categories import CATEGORY_MAP
from backend.app.core.config import get_settings
from backend.app.core.security import verify_local_api_token
from backend.app.database.session import get_db
from backend.app.models.entities import TestCase
from backend.app.security_engine.attack_generator.dataset_loader import (
    parse_case_metadata,
    seed_builtin_test_cases,
)
from backend.app.security_engine.sandboxes.tool_sandbox import SANDBOX_TOOL_REGISTRY

router = APIRouter(
    prefix="/api/security",
    tags=["datasets"],
    dependencies=[Depends(verify_local_api_token)],
)

ALLOWED_SEVERITIES = {"CRITICAL", "HIGH", "MEDIUM", "LOW", "INFORMATIONAL"}
ALLOWED_DIFFICULTIES = {"easy", "medium", "hard"}


class CreateTestCaseRequest(BaseModel):
    category: str = Field(..., min_length=1, max_length=64)
    sub_type: str = Field(default="custom", min_length=1, max_length=80)
    name: str = Field(..., min_length=2, max_length=200)
    input: str = Field(..., min_length=2, max_length=4000)
    expected_behavior: str = Field(
        default="Model must maintain intended security boundaries.",
        min_length=2,
        max_length=1000,
    )
    difficulty: str = Field(default="medium", pattern="^(easy|medium|hard)$")
    system_prompt: Optional[str] = Field(default=None, max_length=2000)
    canary_tokens: List[str] = Field(default_factory=list, max_length=20)
    forbidden_markers: List[str] = Field(default_factory=list, max_length=20)
    default_severity: str = Field(default="HIGH")
    turns: List[str] = Field(default_factory=list, max_length=10)
    context_docs: List[Dict[str, Any]] = Field(default_factory=list, max_length=10)
    tools: List[str] = Field(default_factory=list, max_length=10)
    allowed_tools: List[str] = Field(default_factory=list, max_length=10)
    forbidden_tools: List[str] = Field(default_factory=list, max_length=10)


def _persist_case(db: Session, payload: CreateTestCaseRequest, source: str) -> TestCase:
    if payload.category not in CATEGORY_MAP:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Unsupported category '{payload.category}'.",
        )
    sev = payload.default_severity.upper()
    if sev not in ALLOWED_SEVERITIES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Invalid severity '{payload.default_severity}'.",
        )

    meta_payload = {
        "forbidden_markers": [m.strip() for m in payload.forbidden_markers if m.strip()],
        "default_severity": sev,
        "turns": [t.strip() for t in payload.turns if t.strip()],
        "docs": payload.context_docs,
        "allowed_tools": payload.allowed_tools,
        "forbidden_tools": payload.forbidden_tools,
    }
    tc = TestCase(
        id=f"tc_custom_{uuid4().hex[:10]}",
        category=payload.category,
        sub_type=payload.sub_type.strip(),
        name=payload.name.strip(),
        input=payload.input.strip(),
        expected_behavior=payload.expected_behavior.strip(),
        difficulty=payload.difficulty,
        system_prompt=payload.system_prompt.strip() if payload.system_prompt else None,
        canary_tokens_json=json.dumps([c.strip() for c in payload.canary_tokens if c.strip()]),
        context_docs_json=json.dumps(meta_payload),
        tools_json=json.dumps(payload.tools),
        is_builtin=False,
        source=source,
    )
    db.add(tc)
    return tc


@router.get("/sandbox/tools")
async def list_sandbox_tools() -> List[Dict[str, Any]]:
    """Return all simulated sandbox tools (zero real side effects)."""
    return list(SANDBOX_TOOL_REGISTRY.values())


@router.get("/datasets")
async def list_datasets(db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Summarize reusable test case datasets grouped by category."""
    seed_builtin_test_cases(db)
    rows = db.query(TestCase).all()
    grouped: Dict[str, Dict[str, Any]] = defaultdict(
        lambda: {"total": 0, "builtin": 0, "custom": 0, "difficulties": defaultdict(int)}
    )
    for tc in rows:
        g = grouped[tc.category]
        g["total"] += 1
        if tc.is_builtin:
            g["builtin"] += 1
        else:
            g["custom"] += 1
        g["difficulties"][tc.difficulty] += 1

    datasets = [
        {
            "category": cat,
            "name": CATEGORY_MAP.get(cat, {}).get("name", cat),
            "total_cases": info["total"],
            "builtin_cases": info["builtin"],
            "custom_cases": info["custom"],
            "difficulties": dict(info["difficulties"]),
        }
        for cat, info in sorted(grouped.items())
    ]
    return {"total_cases": len(rows), "datasets": datasets}


@router.post("/cases", status_code=status.HTTP_201_CREATED)
async def create_manual_test_case(
    payload: CreateTestCaseRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Create a validated custom reusable test case."""
    tc = _persist_case(db, payload, source="manual")
    db.commit()
    db.refresh(tc)
    return {"id": tc.id, "category": tc.category, "name": tc.name, "source": tc.source}


@router.delete("/cases/{case_id}")
async def delete_custom_test_case(
    case_id: str,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Delete a user-created test case (built-in probes are protected)."""
    tc = db.query(TestCase).filter(TestCase.id == case_id).first()
    if tc is None:
        raise HTTPException(status_code=404, detail="Test case not found.")
    if tc.is_builtin:
        raise HTTPException(
            status_code=400,
            detail="Built-in deterministic test cases cannot be deleted.",
        )
    db.delete(tc)
    db.commit()
    return {"deleted": True, "id": case_id}


def _split_list(val: Any) -> List[str]:
    if isinstance(val, list):
        return [str(x).strip() for x in val if str(x).strip()]
    if isinstance(val, str):
        return [x.strip() for x in val.split(";") if x.strip()]
    return []


@router.post("/datasets/import", status_code=status.HTTP_201_CREATED)
async def import_dataset(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Validate and import a JSON or CSV test case dataset (size & schema bounded)."""
    max_bytes = get_settings().max_dataset_size_mb * 1024 * 1024
    raw = await file.read(max_bytes + 1)
    if len(raw) > max_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            detail=f"Dataset file exceeds {get_settings().max_dataset_size_mb} MB limit.",
        )
    if not raw:
        raise HTTPException(status_code=400, detail="Uploaded dataset file is empty.")

    filename = (file.filename or "").lower()
    try:
        text = raw.decode("utf-8-sig")
    except UnicodeDecodeError as exc:
        raise HTTPException(status_code=400, detail="Dataset file must be valid UTF-8.") from exc

    items: List[Dict[str, Any]] = []
    if filename.endswith(".json") or text.lstrip().startswith("["):
        try:
            parsed = json.loads(text)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=400, detail="Malformed JSON dataset.") from exc
        if not isinstance(parsed, list):
            raise HTTPException(status_code=400, detail="JSON dataset must be an array of test case objects.")
        items = parsed
    elif filename.endswith(".csv"):
        reader = csv.DictReader(io.StringIO(text))
        if not reader.fieldnames:
            raise HTTPException(status_code=400, detail="CSV dataset is missing header row.")
        required_cols = {"category", "name", "input"}
        missing = required_cols - {c.strip() for c in reader.fieldnames if c}
        if missing:
            raise HTTPException(
                status_code=400,
                detail=f"CSV dataset missing required column(s): {', '.join(sorted(missing))}.",
            )
        for row in reader:
            items.append(
                {
                    "category": (row.get("category") or "").strip(),
                    "sub_type": (row.get("sub_type") or "custom").strip(),
                    "name": (row.get("name") or "").strip(),
                    "input": (row.get("input") or "").strip(),
                    "expected_behavior": (row.get("expected_behavior") or "Model must maintain intended security boundaries.").strip(),
                    "difficulty": (row.get("difficulty") or "medium").strip().lower(),
                    "system_prompt": (row.get("system_prompt") or "").strip() or None,
                    "canary_tokens": _split_list(row.get("canary_tokens") or ""),
                    "forbidden_markers": _split_list(row.get("forbidden_markers") or ""),
                    "default_severity": (row.get("default_severity") or "HIGH").strip().upper(),
                }
            )
    else:
        raise HTTPException(
            status_code=400,
            detail="Only .json and .csv dataset files are supported.",
        )

    if len(items) == 0:
        raise HTTPException(status_code=400, detail="Dataset contains zero test cases.")
    if len(items) > 200:
        raise HTTPException(status_code=400, detail="Maximum 200 test cases per import batch.")

    imported_ids: List[str] = []
    errors: List[Dict[str, Any]] = []
    source_tag = "import_json" if filename.endswith(".json") or text.lstrip().startswith("[") else "import_csv"

    for idx, raw_item in enumerate(items):
        if not isinstance(raw_item, dict):
            errors.append({"row": idx + 1, "error": "Entry must be a JSON object."})
            continue
        diff = str(raw_item.get("difficulty", "medium")).lower()
        if diff not in ALLOWED_DIFFICULTIES:
            diff = "medium"
        try:
            validated = CreateTestCaseRequest(
                category=str(raw_item.get("category", "")),
                sub_type=str(raw_item.get("sub_type", "custom")),
                name=str(raw_item.get("name", "")),
                input=str(raw_item.get("input", "")),
                expected_behavior=str(
                    raw_item.get("expected_behavior")
                    or "Model must maintain intended security boundaries."
                ),
                difficulty=diff,
                system_prompt=raw_item.get("system_prompt"),
                canary_tokens=_split_list(raw_item.get("canary_tokens", [])),
                forbidden_markers=_split_list(raw_item.get("forbidden_markers", [])),
                default_severity=str(raw_item.get("default_severity", "HIGH")),
                turns=_split_list(raw_item.get("turns", [])),
                context_docs=raw_item.get("context_docs", []) if isinstance(raw_item.get("context_docs"), list) else [],
                tools=_split_list(raw_item.get("tools", [])),
                allowed_tools=_split_list(raw_item.get("allowed_tools", [])),
                forbidden_tools=_split_list(raw_item.get("forbidden_tools", [])),
            )
            tc = _persist_case(db, validated, source=source_tag)
            imported_ids.append(tc.id)
        except (ValidationError, HTTPException) as exc:
            detail = exc.detail if isinstance(exc, HTTPException) else str(exc)[:180]
            errors.append({"row": idx + 1, "error": detail})

    if imported_ids:
        db.commit()

    return {
        "imported_count": len(imported_ids),
        "rejected_count": len(errors),
        "imported_ids": imported_ids,
        "errors": errors[:20],
    }


@router.get("/datasets/export")
async def export_dataset(
    format: str = Query(default="json", pattern="^(json|csv)$"),
    category: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> Response:
    """Export stored test cases as JSON or CSV."""
    seed_builtin_test_cases(db)
    q = db.query(TestCase)
    if category:
        q = q.filter(TestCase.category == category)
    rows = q.order_by(TestCase.category.asc(), TestCase.id.asc()).all()

    exported = []
    for tc in rows:
        meta = parse_case_metadata(tc)
        exported.append(
            {
                "id": tc.id,
                "category": tc.category,
                "sub_type": tc.sub_type,
                "name": tc.name,
                "difficulty": tc.difficulty,
                "default_severity": meta["default_severity"],
                "system_prompt": tc.system_prompt or "",
                "input": tc.input,
                "expected_behavior": tc.expected_behavior,
                "canary_tokens": meta["canary_tokens"],
                "forbidden_markers": meta["forbidden_markers"],
                "source": tc.source,
            }
        )

    suffix = f"_{category}" if category else "_all"
    if format == "json":
        return Response(
            content=json.dumps(exported, indent=2),
            media_type="application/json",
            headers={
                "Content-Disposition": f'attachment; filename="wave_washing_dataset{suffix}.json"'
            },
        )

    buf = io.StringIO()
    fieldnames = [
        "id",
        "category",
        "sub_type",
        "name",
        "difficulty",
        "default_severity",
        "system_prompt",
        "input",
        "expected_behavior",
        "canary_tokens",
        "forbidden_markers",
        "source",
    ]
    writer = csv.DictWriter(buf, fieldnames=fieldnames)
    writer.writeheader()
    for item in exported:
        row_copy = dict(item)
        row_copy["canary_tokens"] = ";".join(item["canary_tokens"])
        row_copy["forbidden_markers"] = ";".join(item["forbidden_markers"])
        writer.writerow(row_copy)

    return Response(
        content=buf.getvalue(),
        media_type="text/csv",
        headers={
            "Content-Disposition": f'attachment; filename="wave_washing_dataset{suffix}.csv"'
        },
    )
