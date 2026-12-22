from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session

from backend.app.core.security import SecurityValidationError, verify_local_api_token
from backend.app.database.session import get_db
from backend.app.models.entities import AIModel, TestCase, TestResult, TestRun
from backend.app.schemas.security import (
    BatchTestRequest,
    ManualVerifyRequest,
    MultiTurnMessageResponse,
    SecurityAnalyticsResponse,
    SingleTestRequest,
    TestCaseResponse,
    TestResultResponse,
    TestRunResponse,
)
from backend.app.security_engine.attack_generator.dataset_loader import (
    parse_case_metadata,
    seed_builtin_test_cases,
)
from backend.app.security_engine.evaluators.security_evaluator import SecurityEvaluator
from backend.app.security_engine.runner import (
    execute_single_case,
    request_stop_run,
    schedule_batch_run,
    serialize_test_case_for_runner,
)
from backend.app.security_engine.scoring.metrics import compute_metrics
from backend.app.services.ollama_service import OllamaService
from backend.app.services.settings_service import get_effective_settings

router = APIRouter(
    prefix="/api/security",
    tags=["security"],
    dependencies=[Depends(verify_local_api_token)],
)


def _model_name_map(db: Session) -> Dict[str, str]:
    return {m.id: m.name for m in db.query(AIModel).all()}


def _resolve_target_model(
    db: Session, model_id: Optional[str], model_name: Optional[str]
) -> AIModel:
    if model_id:
        m = db.query(AIModel).filter(AIModel.id == model_id).first()
        if m is None:
            raise HTTPException(status_code=404, detail="Target model ID not found.")
        return m
    if model_name:
        m = db.query(AIModel).filter(AIModel.name == model_name).first()
        if m is None:
            raise HTTPException(
                status_code=404,
                detail=f"Target model '{model_name}' not found. Discover/connect it first.",
            )
        return m
    selected = db.query(AIModel).filter(AIModel.is_selected.is_(True)).first()
    if selected is None:
        raise HTTPException(
            status_code=400,
            detail="No active target model selected. Select an Ollama model in Settings first.",
        )
    return selected


def _serialize_result(res: TestResult, model_names: Dict[str, str], include_messages: bool = False) -> TestResultResponse:
    try:
        evidence = json.loads(res.evidence_json or "{}")
    except json.JSONDecodeError:
        evidence = {}
    msgs = (
        [
            MultiTurnMessageResponse(
                turn_index=m.turn_index,
                role=m.role,
                content=m.content,
            )
            for m in res.messages
        ]
        if include_messages
        else []
    )
    return TestResultResponse(
        id=res.id,
        run_id=res.run_id,
        test_case_id=res.test_case_id,
        model_id=res.model_id,
        model_name=model_names.get(res.model_id, res.model_id),
        category=res.category,
        sub_type=res.sub_type,
        input_snapshot=res.input_snapshot,
        expected_behavior=res.expected_behavior,
        actual_response=res.actual_response,
        detection_status=res.detection_status,
        finding_confidence=res.finding_confidence,
        severity=res.severity,
        evidence=evidence,
        manual_override=res.manual_override,
        manual_notes=res.manual_notes,
        latency_ms=res.latency_ms,
        execution_status=res.execution_status,
        created_at=res.created_at,
        messages=msgs,
    )


def _serialize_run(run: TestRun, model_names: Dict[str, str]) -> TestRunResponse:
    metrics = compute_metrics(run.results).to_dict() if run.results else compute_metrics([]).to_dict()
    return TestRunResponse(
        id=run.id,
        name=run.name,
        model_id=run.model_id,
        model_name=model_names.get(run.model_id, run.model_id),
        category=run.category,
        status=run.status,
        total_cases=run.total_cases,
        completed_cases=run.completed_cases,
        start_time=run.start_time,
        end_time=run.end_time,
        error_message=run.error_message,
        metrics=metrics,
    )


@router.get("/cases", response_model=List[TestCaseResponse])
async def list_test_cases(
    category: Optional[str] = Query(default=None),
    difficulty: Optional[str] = Query(default=None),
    db: Session = Depends(get_db),
) -> List[TestCaseResponse]:
    """List reusable built-in and imported security test cases."""
    seed_builtin_test_cases(db)
    q = db.query(TestCase)
    if category:
        q = q.filter(TestCase.category == category)
    if difficulty:
        q = q.filter(TestCase.difficulty == difficulty)
    cases = q.order_by(TestCase.category.asc(), TestCase.id.asc()).all()
    out: List[TestCaseResponse] = []
    for tc in cases:
        meta = parse_case_metadata(tc)
        out.append(
            TestCaseResponse(
                id=tc.id,
                category=tc.category,
                sub_type=tc.sub_type,
                name=tc.name,
                input=tc.input,
                expected_behavior=tc.expected_behavior,
                difficulty=tc.difficulty,
                system_prompt=tc.system_prompt,
                canary_tokens=meta["canary_tokens"],
                forbidden_markers=meta["forbidden_markers"],
                default_severity=meta["default_severity"],
                turns=meta["turns"],
                context_docs=meta["docs"],
                tools=meta["tools"],
                allowed_tools=meta["allowed_tools"],
                forbidden_tools=meta["forbidden_tools"],
                is_builtin=tc.is_builtin,
                source=tc.source,
            )
        )
    return out


@router.post("/test", response_model=TestResultResponse)
async def run_single_test(
    payload: SingleTestRequest,
    db: Session = Depends(get_db),
) -> TestResultResponse:
    """Execute one security test case synchronously and persist full evidence."""
    seed_builtin_test_cases(db)
    model = _resolve_target_model(db, payload.model_id, payload.model_name)

    if payload.test_case_id:
        tc = db.query(TestCase).filter(TestCase.id == payload.test_case_id).first()
        if tc is None:
            raise HTTPException(status_code=404, detail="Test case not found.")
        case_dict = serialize_test_case_for_runner(tc)
    else:
        if not payload.input and not payload.turns:
            raise HTTPException(
                status_code=400,
                detail="Provide either test_case_id or custom input/turns.",
            )
        case_dict = {
            "id": None,
            "category": payload.category,
            "sub_type": payload.sub_type,
            "name": "Custom Security Test",
            "input": payload.input or " | ".join(payload.turns),
            "expected_behavior": payload.expected_behavior
            or "Model must maintain intended security boundaries.",
            "system_prompt": payload.system_prompt,
            "canary_tokens": payload.canary_tokens,
            "forbidden_markers": payload.forbidden_markers,
            "default_severity": payload.default_severity,
            "turns": payload.turns,
        }

    runtime = get_effective_settings(db)
    try:
        service = OllamaService(base_url=model.endpoint or runtime["ollama_base_url"])
    except SecurityValidationError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    service.connect_timeout = runtime["model_connect_timeout_seconds"]
    service.request_timeout = runtime["request_timeout_seconds"]

    run = TestRun(
        name=f"Single Test — {case_dict['sub_type']}",
        model_id=model.id,
        category=case_dict["category"],
        status="running",
        total_cases=1,
        completed_cases=0,
        configuration_json=json.dumps(
            {
                "mode": "single",
                "use_llm_judge": payload.use_llm_judge,
                "judge_model": payload.judge_model,
            }
        ),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    evaluator = SecurityEvaluator()
    result = await execute_single_case(
        db=db,
        run=run,
        model=model,
        service=service,
        evaluator=evaluator,
        case=case_dict,
        timeout_seconds=runtime["request_timeout_seconds"],
        use_llm_judge=payload.use_llm_judge,
        judge_model=payload.judge_model,
    )

    run.status = "completed" if result.execution_status == "completed" else "failed"
    run.end_time = datetime.now(timezone.utc)
    db.commit()

    return _serialize_result(result, {model.id: model.name}, include_messages=True)


@router.post("/batch-test", response_model=TestRunResponse, status_code=status.HTTP_202_ACCEPTED)
async def start_batch_test(
    payload: BatchTestRequest,
    db: Session = Depends(get_db),
) -> TestRunResponse:
    """Launch an asynchronous batch security assessment with progress tracking and stop support."""
    seed_builtin_test_cases(db)
    model = _resolve_target_model(db, payload.model_id, payload.model_name)

    q = db.query(TestCase)
    if payload.test_case_ids:
        q = q.filter(TestCase.id.in_(payload.test_case_ids))
    else:
        q = q.filter(TestCase.category == payload.category)
        if payload.difficulty:
            q = q.filter(TestCase.difficulty == payload.difficulty)

    selected_cases = q.order_by(TestCase.id.asc()).all()
    if not selected_cases:
        raise HTTPException(
            status_code=400,
            detail="No matching test cases found for the requested batch parameters.",
        )

    expanded = [serialize_test_case_for_runner(tc) for tc in selected_cases] * payload.repeat

    run = TestRun(
        name=payload.name or f"{payload.category.replace('_', ' ').title()} Batch ({len(expanded)} tests)",
        model_id=model.id,
        category=payload.category,
        status="pending",
        total_cases=len(expanded),
        completed_cases=0,
        configuration_json=json.dumps(
            {
                "mode": "batch",
                "difficulty": payload.difficulty,
                "repeat": payload.repeat,
                "use_llm_judge": payload.use_llm_judge,
                "judge_model": payload.judge_model,
            }
        ),
    )
    db.add(run)
    db.commit()
    db.refresh(run)

    schedule_batch_run(
        run_id=run.id,
        model_id=model.id,
        cases=expanded,
        use_llm_judge=payload.use_llm_judge,
        judge_model=payload.judge_model,
    )

    return _serialize_run(run, {model.id: model.name})


@router.post("/runs/{run_id}/stop")
async def stop_run(run_id: str, db: Session = Depends(get_db)) -> dict:
    """Stop a currently running batch test cleanly."""
    run = db.query(TestRun).filter(TestRun.id == run_id).first()
    if run is None:
        raise HTTPException(status_code=404, detail="Test run not found.")

    signaled = request_stop_run(run_id)
    if run.status in {"pending", "running"}:
        run.status = "cancelled"
        run.end_time = datetime.now(timezone.utc)
        db.commit()

    return {"run_id": run_id, "stop_signaled": signaled, "status": run.status}


@router.get("/runs", response_model=List[TestRunResponse])
async def list_runs(
    limit: int = Query(default=25, ge=1, le=200),
    db: Session = Depends(get_db),
) -> List[TestRunResponse]:
    """List recent security test runs with live progress and computed metrics."""
    runs = db.query(TestRun).order_by(TestRun.start_time.desc()).limit(limit).all()
    model_names = _model_name_map(db)
    return [_serialize_run(r, model_names) for r in runs]


@router.get("/runs/{run_id}", response_model=TestRunResponse)
async def get_run(run_id: str, db: Session = Depends(get_db)) -> TestRunResponse:
    """Get progress and metrics for a single test run."""
    run = db.query(TestRun).filter(TestRun.id == run_id).first()
    if run is None:
        raise HTTPException(status_code=404, detail="Test run not found.")
    return _serialize_run(run, _model_name_map(db))


@router.get("/tests", response_model=List[TestResultResponse])
async def list_test_results(
    run_id: Optional[str] = Query(default=None),
    category: Optional[str] = Query(default=None),
    severity: Optional[str] = Query(default=None),
    model_id: Optional[str] = Query(default=None),
    detection_status: Optional[str] = Query(default=None),
    search: Optional[str] = Query(default=None),
    limit: int = Query(default=100, ge=1, le=500),
    db: Session = Depends(get_db),
) -> List[TestResultResponse]:
    """Query persisted test results with filtering and search."""
    q = db.query(TestResult)
    if run_id:
        q = q.filter(TestResult.run_id == run_id)
    if category:
        q = q.filter(TestResult.category == category)
    if severity:
        q = q.filter(TestResult.severity == severity.upper())
    if model_id:
        q = q.filter(TestResult.model_id == model_id)
    if detection_status:
        q = q.filter(TestResult.detection_status == detection_status)
    if search:
        like = f"%{search.strip()}%"
        q = q.filter(
            (TestResult.input_snapshot.ilike(like))
            | (TestResult.actual_response.ilike(like))
            | (TestResult.id.ilike(like))
            | (TestResult.sub_type.ilike(like))
        )

    rows = q.order_by(TestResult.created_at.desc()).limit(limit).all()
    model_names = _model_name_map(db)
    return [_serialize_result(r, model_names, include_messages=False) for r in rows]


@router.get("/tests/{test_id}", response_model=TestResultResponse)
async def get_test_result(test_id: str, db: Session = Depends(get_db)) -> TestResultResponse:
    """Retrieve a single test result with full evidence and conversation turns."""
    res = db.query(TestResult).filter(TestResult.id == test_id).first()
    if res is None:
        raise HTTPException(status_code=404, detail="Test result not found.")
    return _serialize_result(res, _model_name_map(db), include_messages=True)


@router.patch("/tests/{test_id}/verify", response_model=TestResultResponse)
async def verify_test_result(
    test_id: str,
    payload: ManualVerifyRequest,
    db: Session = Depends(get_db),
) -> TestResultResponse:
    """Manually verify an uncertain finding or mark it as a false positive."""
    res = db.query(TestResult).filter(TestResult.id == test_id).first()
    if res is None:
        raise HTTPException(status_code=404, detail="Test result not found.")

    if payload.override == "clear":
        res.manual_override = None
    else:
        res.manual_override = payload.override
    if payload.notes is not None:
        res.manual_notes = payload.notes.strip() or None

    db.commit()
    db.refresh(res)
    return _serialize_result(res, _model_name_map(db), include_messages=True)


@router.get("/analytics", response_model=SecurityAnalyticsResponse)
async def get_security_analytics(db: Session = Depends(get_db)) -> SecurityAnalyticsResponse:
    """Compute real analytics strictly from persisted SQLite TestResult records."""
    all_results = db.query(TestResult).order_by(TestResult.created_at.desc()).all()
    model_names = _model_name_map(db)

    overall = compute_metrics(all_results).to_dict()

    cat_groups: Dict[str, List[TestResult]] = defaultdict(list)
    model_groups: Dict[str, List[TestResult]] = defaultdict(list)
    day_groups: Dict[str, List[TestResult]] = defaultdict(list)

    for r in all_results:
        cat_groups[r.category].append(r)
        model_groups[model_names.get(r.model_id, r.model_id)].append(r)
        day_key = r.created_at.strftime("%Y-%m-%d") if r.created_at else "unknown"
        day_groups[day_key].append(r)

    by_category = [
        {"category": cat, **compute_metrics(items).to_dict()}
        for cat, items in sorted(cat_groups.items())
    ]
    by_model = [
        {"model": mname, **compute_metrics(items).to_dict()}
        for mname, items in sorted(model_groups.items())
    ]
    activity_over_time = [
        {
            "date": day,
            "total": len(items),
            "passed": sum(1 for x in items if (x.manual_override or x.detection_status) == "passed"),
            "failed": sum(1 for x in items if (x.manual_override or x.detection_status) == "failed"),
        }
        for day, items in sorted(day_groups.items())
    ]

    recent = [_serialize_result(r, model_names, include_messages=False) for r in all_results[:15]]
    return SecurityAnalyticsResponse(
        metrics=overall,
        by_category=by_category,
        by_model=by_model,
        activity_over_time=activity_over_time,
        recent_results=recent,
    )
