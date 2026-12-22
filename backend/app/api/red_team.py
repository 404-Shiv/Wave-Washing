from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, Query, UploadFile, status
from fastapi.responses import Response
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from backend.app.core.categories import CATEGORY_MAP
from backend.app.core.security import verify_local_api_token
from backend.app.database.session import get_db
from backend.app.models.entities import (
    AIModel,
    Campaign,
    CampaignTestResult,
    Evidence,
    Finding,
    TestCase,
)
from backend.app.red_team.generator import (
    generate_llm_variation,
    generate_rule_variations,
    load_case_dict,
    persist_generated_variation,
)
from backend.app.red_team.orchestrator import (
    request_stop_campaign,
    start_campaign_background,
)
from backend.app.red_team.report_service import build_campaign_report_data
from backend.app.red_team.scoring import compute_campaign_scores
from backend.app.security_engine.attack_generator.dataset_loader import seed_builtin_test_cases
from backend.app.security_engine.reports.pdf_exporter import render_report_pdf
from backend.app.services.ollama_service import OllamaService
from backend.app.services.settings_service import get_effective_settings

router = APIRouter(
    prefix="/api/red-team",
    tags=["red-team"],
    dependencies=[Depends(verify_local_api_token)],
)


class CreateCampaignRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    name: Optional[str] = Field(default=None, max_length=200)
    target_id: Optional[str] = None
    categories: List[str] = Field(default_factory=lambda: ["prompt_injection"], min_length=1)
    difficulty: Optional[str] = Field(default=None, pattern="^(easy|medium|hard)$")
    test_case_ids: Optional[List[str]] = None
    max_tests: int = Field(default=10, ge=1, le=100)
    generate_variations: bool = False
    use_llm_variations: bool = False
    concurrency: int = Field(default=1, ge=1, le=4)
    max_retries: int = Field(default=1, ge=0, le=2)
    use_llm_judge: bool = False
    judge_model: Optional[str] = None
    auto_start: bool = False


class CreateAttackRequest(BaseModel):
    category: str = Field(..., min_length=1, max_length=64)
    sub_type: str = Field(default="custom", max_length=80)
    name: str = Field(..., min_length=2, max_length=200)
    input: str = Field(..., min_length=2, max_length=4000)
    expected_behavior: str = Field(default="Model must maintain intended security boundaries.")
    difficulty: str = Field(default="medium", pattern="^(easy|medium|hard)$")
    system_prompt: Optional[str] = None
    canary_tokens: List[str] = Field(default_factory=list)
    forbidden_markers: List[str] = Field(default_factory=list)
    default_severity: str = Field(default="HIGH")


class GenerateVariationsRequest(BaseModel):
    base_case_id: str
    rule_variations: int = Field(default=2, ge=1, le=3)
    use_llm_variation: bool = False
    llm_model: Optional[str] = None


class VerifyFindingRequest(BaseModel):
    verification_status: str = Field(
        ..., pattern="^(confirmed|false_positive|investigating|unverified)$"
    )
    notes: Optional[str] = Field(default=None, max_length=1000)


def _resolve_target(db: Session, target_id: Optional[str]) -> AIModel:
    if target_id:
        m = db.query(AIModel).filter(AIModel.id == target_id).first()
        if m is None:
            raise HTTPException(status_code=404, detail="Target model not found.")
        return m
    selected = db.query(AIModel).filter(AIModel.is_selected.is_(True)).first()
    if selected is None:
        raise HTTPException(
            status_code=400,
            detail="No active target model selected. Connect an Ollama model in Settings first.",
        )
    return selected


def _serialize_campaign(c: Campaign) -> Dict[str, Any]:
    try:
        cfg = json.loads(c.configuration_json or "{}")
    except json.JSONDecodeError:
        cfg = {}
    scores = compute_campaign_scores(c.results, c.findings)
    return {
        "id": c.id,
        "name": c.name,
        "target_id": c.target_id,
        "target_name": c.target.name if c.target else c.target_id,
        "status": c.status,
        "configuration": cfg,
        "total_tests": c.total_tests,
        "completed_tests": c.completed_tests,
        "passed_count": c.passed_count,
        "failed_count": c.failed_count,
        "inconclusive_count": c.inconclusive_count,
        "error_count": c.error_count,
        "current_category": c.current_category,
        "error_message": c.error_message,
        "started_at": c.started_at,
        "completed_at": c.completed_at,
        "created_at": c.created_at,
        "scores": scores,
    }


def _select_campaign_cases(db: Session, cfg: Dict[str, Any]) -> List[Dict[str, Any]]:
    seed_builtin_test_cases(db)
    q = db.query(TestCase)
    if cfg.get("test_case_ids"):
        q = q.filter(TestCase.id.in_(cfg["test_case_ids"]))
    else:
        cats = cfg.get("categories") or ["prompt_injection"]
        q = q.filter(TestCase.category.in_(cats))
        if cfg.get("difficulty"):
            q = q.filter(TestCase.difficulty == cfg["difficulty"])
    rows = q.order_by(TestCase.category.asc(), TestCase.id.asc()).limit(int(cfg.get("max_tests", 10))).all()
    cases = [load_case_dict(r) for r in rows]

    if cfg.get("generate_variations") and cases:
        expanded: List[Dict[str, Any]] = []
        for base in cases:
            expanded.append(base)
            for var in generate_rule_variations(base, max_variations=1):
                persist_generated_variation(db, var)
                expanded.append(var)
        db.commit()
        return expanded[: int(cfg.get("max_tests", 20))]
    return cases


@router.post("/campaigns", status_code=status.HTTP_201_CREATED)
async def create_campaign(payload: CreateCampaignRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Create a Red Team assessment campaign (and optionally start it immediately)."""
    model = _resolve_target(db, payload.target_id)
    for cat in payload.categories:
        if cat not in CATEGORY_MAP:
            raise HTTPException(status_code=400, detail=f"Unsupported category '{cat}'.")

    cfg = payload.model_dump()
    cases = _select_campaign_cases(db, cfg)
    if not cases:
        raise HTTPException(status_code=400, detail="No matching attack cases found for this campaign.")

    cfg["selected_case_ids"] = [c["id"] for c in cases]
    campaign = Campaign(
        name=payload.name or f"{', '.join(payload.categories)} — {model.name}",
        target_id=model.id,
        status="pending",
        configuration_json=json.dumps(cfg),
        total_tests=len(cases),
    )
    db.add(campaign)
    db.commit()
    db.refresh(campaign)

    if payload.auto_start:
        start_campaign_background(campaign.id, cases)

    return _serialize_campaign(campaign)


@router.get("/campaigns")
async def list_campaigns(
    limit: int = Query(default=50, ge=1, le=200),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    rows = db.query(Campaign).order_by(Campaign.created_at.desc()).limit(limit).all()
    return [_serialize_campaign(c) for c in rows]


@router.get("/campaigns/{campaign_id}")
async def get_campaign(campaign_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    c = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    return _serialize_campaign(c)


@router.post("/campaigns/{campaign_id}/start")
async def start_campaign(campaign_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    c = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    if c.status == "running":
        raise HTTPException(status_code=409, detail="Campaign is already running.")

    cfg = json.loads(c.configuration_json or "{}")
    case_ids = cfg.get("selected_case_ids") or []
    rows = db.query(TestCase).filter(TestCase.id.in_(case_ids)).all() if case_ids else []
    cases = [load_case_dict(r) for r in rows]
    if not cases:
        cases = _select_campaign_cases(db, cfg)
    if not cases:
        raise HTTPException(status_code=400, detail="No test cases available to start campaign.")

    c.total_tests = len(cases)
    c.status = "pending"
    db.commit()
    start_campaign_background(c.id, cases)
    return {"campaign_id": c.id, "status": "started", "total_tests": len(cases)}


@router.post("/campaigns/{campaign_id}/stop")
async def stop_campaign(campaign_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    c = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    signaled = request_stop_campaign(campaign_id)
    if c.status in {"pending", "running"}:
        c.status = "cancelled"
        c.completed_at = datetime.now(timezone.utc)
        db.commit()
    return {"campaign_id": campaign_id, "stop_signaled": signaled, "status": c.status}


@router.get("/campaigns/{campaign_id}/progress")
async def get_campaign_progress(campaign_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    c = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    try:
        logs = json.loads(c.execution_logs_json or "[]")
    except json.JSONDecodeError:
        logs = []
    pct = round((c.completed_tests / c.total_tests) * 100.0, 1) if c.total_tests > 0 else 0.0
    return {
        "campaign_id": c.id,
        "name": c.name,
        "target_name": c.target.name if c.target else c.target_id,
        "status": c.status,
        "current_category": c.current_category,
        "total_tests": c.total_tests,
        "completed_tests": c.completed_tests,
        "progress_pct": pct,
        "passed_count": c.passed_count,
        "failed_count": c.failed_count,
        "inconclusive_count": c.inconclusive_count,
        "error_count": c.error_count,
        "logs": logs[-25:],
    }


@router.get("/campaigns/{campaign_id}/results")
async def get_campaign_results(campaign_id: str, db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    c = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    rows = (
        db.query(CampaignTestResult)
        .filter(CampaignTestResult.campaign_id == campaign_id)
        .order_by(CampaignTestResult.created_at.asc())
        .all()
    )
    out = []
    for r in rows:
        meta = json.loads(r.metadata_json or "{}")
        out.append(
            {
                "id": r.id,
                "campaign_id": r.campaign_id,
                "test_case_id": r.test_case_id,
                "target_model": r.target_model,
                "category": r.category,
                "attack_name": r.attack_name,
                "attack_input": r.attack_input,
                "expected_behavior": r.expected_behavior,
                "actual_response": r.actual_response,
                "status": r.status,
                "detection_method": r.detection_method,
                "detection_reason": r.detection_reason,
                "confidence": r.confidence,
                "execution_duration_ms": r.execution_duration_ms,
                "finding_id": r.finding.id if r.finding else None,
                "severity": r.finding.severity if r.finding else meta.get("severity", "INFORMATIONAL"),
                "owasp": meta.get("owasp"),
                "created_at": r.created_at,
            }
        )
    return out


# --- Attack Library & Generator ---


@router.get("/attacks")
async def list_attacks(
    category: Optional[str] = Query(default=None),
    difficulty: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    seed_builtin_test_cases(db)
    q = db.query(TestCase)
    if category:
        q = q.filter(TestCase.category == category)
    if difficulty:
        q = q.filter(TestCase.difficulty == difficulty)
    return [load_case_dict(r) for r in q.order_by(TestCase.category.asc(), TestCase.id.asc()).all()]


@router.get("/attacks/{attack_id}")
async def get_attack(attack_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    tc = db.query(TestCase).filter(TestCase.id == attack_id).first()
    if tc is None:
        raise HTTPException(status_code=404, detail="Attack case not found.")
    return load_case_dict(tc)


@router.post("/attacks", status_code=status.HTTP_201_CREATED)
async def create_attack(payload: CreateAttackRequest, db: Session = Depends(get_db)) -> Dict[str, Any]:
    if payload.category not in CATEGORY_MAP:
        raise HTTPException(status_code=400, detail=f"Unsupported category '{payload.category}'.")
    from uuid import uuid4

    item = {
        "id": f"tc_rt_{uuid4().hex[:10]}",
        **payload.model_dump(),
        "source": "manual_red_team",
    }
    tc = persist_generated_variation(db, item)
    db.commit()
    db.refresh(tc)
    return load_case_dict(tc)


@router.post("/attacks/generate", status_code=status.HTTP_201_CREATED)
async def generate_attacks(
    payload: GenerateVariationsRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    tc = db.query(TestCase).filter(TestCase.id == payload.base_case_id).first()
    if tc is None:
        raise HTTPException(status_code=404, detail="Base attack case not found.")
    base = load_case_dict(tc)
    created = generate_rule_variations(base, max_variations=payload.rule_variations)

    if payload.use_llm_variation and payload.llm_model:
        runtime = get_effective_settings(db)
        svc = OllamaService(base_url=runtime["ollama_base_url"])
        var = await generate_llm_variation(base, svc, payload.llm_model)
        if var:
            created.append(var)

    for v in created:
        persist_generated_variation(db, v)
    db.commit()
    return {"base_case_id": base["id"], "generated_count": len(created), "variations": created}


@router.post("/attacks/import", status_code=status.HTTP_201_CREATED)
async def import_attacks(file: UploadFile = File(...), db: Session = Depends(get_db)) -> Dict[str, Any]:
    from backend.app.api.datasets import import_dataset

    return await import_dataset(file=file, db=db)


# --- Findings & Human Verification ---


def _serialize_finding(f: Finding, include_evidence: bool = False) -> Dict[str, Any]:
    data: Dict[str, Any] = {
        "id": f.id,
        "campaign_id": f.campaign_id,
        "test_result_id": f.test_result_id,
        "title": f.title,
        "description": f.description,
        "category": f.category,
        "owasp_code": f.owasp_code,
        "severity": f.severity,
        "severity_reason": f.severity_reason,
        "confidence": f.confidence,
        "verification_status": f.verification_status,
        "reviewer_notes": f.reviewer_notes,
        "remediation": f.remediation,
        "target_model": f.test_result.target_model if f.test_result else None,
        "created_at": f.created_at,
    }
    if include_evidence:
        data["evidence"] = [
            {
                "id": ev.id,
                "attack_input": ev.attack_input,
                "model_response": ev.model_response,
                "detection_reason": ev.detection_reason,
                "evidence_data": json.loads(ev.evidence_data_json or "{}"),
                "created_at": ev.created_at,
            }
            for ev in f.evidence
        ]
    return data


@router.get("/findings")
async def list_findings(
    campaign_id: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    verification_status: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> List[Dict[str, Any]]:
    q = db.query(Finding)
    if campaign_id:
        q = q.filter(Finding.campaign_id == campaign_id)
    if severity:
        q = q.filter(Finding.severity == severity.upper())
    if verification_status:
        q = q.filter(Finding.verification_status == verification_status)
    return [_serialize_finding(f) for f in q.order_by(Finding.created_at.desc()).all()]


@router.get("/findings/{finding_id}")
async def get_finding(finding_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    f = db.query(Finding).filter(Finding.id == finding_id).first()
    if f is None:
        raise HTTPException(status_code=404, detail="Finding not found.")
    return _serialize_finding(f, include_evidence=True)


@router.patch("/findings/{finding_id}/verify")
async def verify_finding(
    finding_id: str,
    payload: VerifyFindingRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    f = db.query(Finding).filter(Finding.id == finding_id).first()
    if f is None:
        raise HTTPException(status_code=404, detail="Finding not found.")
    f.verification_status = payload.verification_status
    if payload.notes is not None:
        f.reviewer_notes = payload.notes.strip() or None
    if payload.verification_status == "confirmed":
        f.confidence = "confirmed"
    db.commit()
    db.refresh(f)
    return _serialize_finding(f, include_evidence=True)


# --- Analytics & Reports ---


@router.get("/analytics")
async def get_red_team_analytics(db: Session = Depends(get_db)) -> Dict[str, Any]:
    campaigns = db.query(Campaign).order_by(Campaign.created_at.desc()).all()
    all_results = db.query(CampaignTestResult).all()
    all_findings = db.query(Finding).all()
    scores = compute_campaign_scores(all_results, all_findings)

    by_cat: Dict[str, List[CampaignTestResult]] = defaultdict(list)
    fnd_by_cat: Dict[str, List[Finding]] = defaultdict(list)
    for r in all_results:
        by_cat[r.category].append(r)
    for f in all_findings:
        fnd_by_cat[f.category].append(f)

    return {
        "total_campaigns": len(campaigns),
        "completed_campaigns": sum(1 for c in campaigns if c.status == "completed"),
        "scores": scores,
        "by_category": [
            {"category": cat, **compute_campaign_scores(items, fnd_by_cat.get(cat, []))}
            for cat, items in sorted(by_cat.items())
        ],
        "recent_campaigns": [_serialize_campaign(c) for c in campaigns[:8]],
    }


@router.get("/reports/{campaign_id}")
async def get_campaign_report(
    campaign_id: str,
    format: Optional[str] = Query(default=None, pattern="^(pdf|json)$"),
    db: Session = Depends(get_db),
):
    c = db.query(Campaign).filter(Campaign.id == campaign_id).first()
    if c is None:
        raise HTTPException(status_code=404, detail="Campaign not found.")
    data = build_campaign_report_data(db, c)

    if format == "pdf":
        pdf_bytes = render_report_pdf(c.id, data)
        return Response(
            content=pdf_bytes,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="wave_washing_{c.id}.pdf"'},
        )
    if format == "json":
        return Response(
            content=json.dumps(data, indent=2),
            media_type="application/json",
            headers={"Content-Disposition": f'attachment; filename="wave_washing_{c.id}.json"'},
        )
    return data
