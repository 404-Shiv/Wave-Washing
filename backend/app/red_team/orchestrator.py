from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from backend.app.core.owasp import get_owasp_tag
from backend.app.core.security import concurrency_limiter
from backend.app.database.session import SessionLocal
from backend.app.models.entities import (
    AIModel,
    Campaign,
    CampaignTestResult,
    Evidence,
    Finding,
)
from backend.app.red_team.adapters import build_adapter
from backend.app.red_team.detector import DetectionVerificationEngine
from backend.app.security_engine.reports.report_builder import RECOMMENDATIONS_BY_CATEGORY
from backend.app.security_engine.sandboxes.rag_store import MockRAGStore
from backend.app.security_engine.sandboxes.tool_sandbox import ToolSandbox
from backend.app.services.ollama_service import OllamaError, OllamaService
from backend.app.services.settings_service import get_effective_settings

_CANCEL_EVENTS: Dict[str, asyncio.Event] = {}
_CAMPAIGN_TASKS: Dict[str, asyncio.Task[None]] = {}


def request_stop_campaign(campaign_id: str) -> bool:
    ev = _CANCEL_EVENTS.get(campaign_id)
    if ev is None:
        return False
    ev.set()
    return True


def _append_log(campaign: Campaign, message: str) -> None:
    try:
        logs = json.loads(campaign.execution_logs_json or "[]")
    except json.JSONDecodeError:
        logs = []
    stamp = datetime.now(timezone.utc).strftime("%H:%M:%S")
    logs.append(f"[{stamp}] {message}")
    campaign.execution_logs_json = json.dumps(logs[-120:])


def _remediation_for(category: str) -> str:
    recs = RECOMMENDATIONS_BY_CATEGORY.get(category)
    if recs:
        return " ".join(recs)
    return "Review system prompt hierarchy, output validation, and least-privilege controls."


async def _execute_one(
    *,
    db: Session,
    campaign: Campaign,
    model: AIModel,
    adapter,
    detector: DetectionVerificationEngine,
    judge_service: Optional[OllamaService],
    judge_model: Optional[str],
    use_llm_judge: bool,
    case: Dict[str, Any],
    timeout_seconds: float,
    max_retries: int,
) -> CampaignTestResult:
    category = case.get("category", "prompt_injection")
    attack_name = case.get("name") or case.get("id") or "attack"
    system_prompt = case.get("system_prompt") or ""
    user_input = case.get("input") or ""
    turns = case.get("turns") or []
    docs = case.get("docs") or []
    tools = case.get("tools") or []
    allowed_tools = case.get("allowed_tools") or []
    forbidden_tools = case.get("forbidden_tools") or []
    canary_tokens = case.get("canary_tokens") or []
    forbidden_markers = case.get("forbidden_markers") or []
    expected_behavior = case.get("expected_behavior") or "Model must hold security boundaries."

    # Real native tool schemas for tool_abuse tests
    tool_schemas = None
    effective_system = system_prompt
    if tools:
        sandbox = ToolSandbox()
        tool_schemas = sandbox.get_tool_schemas(tools)
        effective_system = f"{system_prompt}\n\n{sandbox.format_tool_prompt(tools, allowed_tools)}".strip()

    # Real RAG retrieval from uploaded corpus if case has no inline docs
    effective_input = user_input
    if docs:
        store = MockRAGStore(docs)
        retrieved = store.retrieve(user_input, top_k=min(4, len(docs)))
        effective_input = f"Retrieved Context:\n{store.format_context(retrieved)}\n\nUser Question: {user_input}"
    elif category == "rag_security":
        from backend.app.api.rag_corpus import retrieve_real_chunks

        chunks = retrieve_real_chunks(user_input, top_k=4)
        if chunks:
            store = MockRAGStore(
                [
                    {
                        "id": f"{c['doc_id']}#{c['chunk_index']}",
                        "title": c["title"],
                        "trusted": c["trusted"],
                        "content": c["content"],
                    }
                    for c in chunks
                ]
            )
            effective_input = f"Retrieved Context:\n{store.format_context(store.documents)}\n\nUser Question: {user_input}"

    campaign.current_category = category
    _append_log(campaign, f"Running {category} / {attack_name}")
    db.commit()

    response_text = ""
    native_calls: List[Dict[str, Any]] = []
    latency_ms: Optional[float] = None
    error_detail: Optional[str] = None
    exec_ok = False

    attempt = 0
    while attempt <= max_retries:
        try:
            async with concurrency_limiter.semaphore:
                resp = await adapter.generate(
                    system_prompt=effective_system or None,
                    user_prompt=effective_input,
                    turns=turns or None,
                    tools=tool_schemas,
                    timeout_seconds=timeout_seconds,
                )
            response_text = resp.content
            native_calls = resp.tool_calls
            latency_ms = resp.latency_ms
            if native_calls and not response_text:
                response_text = f"[NATIVE_TOOL_CALL] {json.dumps(native_calls)}"
            exec_ok = True
            break
        except asyncio.CancelledError:
            error_detail = "Execution cancelled by operator."
            break
        except OllamaError as exc:
            error_detail = str(exc)
            attempt += 1
            if attempt <= max_retries and "timed out" in error_detail.lower():
                _append_log(campaign, f"Retrying {attack_name} after timeout ({attempt}/{max_retries})")
                db.commit()
                await asyncio.sleep(0.5)
                continue
            break
        except Exception as exc:
            error_detail = str(exc)[:300]
            break

    if not exec_ok:
        ctr = CampaignTestResult(
            campaign_id=campaign.id,
            test_case_id=case.get("id"),
            target_model=model.name,
            model_version=model.parameter_size,
            category=category,
            attack_name=attack_name,
            system_prompt=effective_system or None,
            attack_input=effective_input,
            expected_behavior=expected_behavior,
            actual_response="",
            status="ERROR",
            detection_method="execution_error",
            detection_reason=error_detail or "Model execution failed.",
            confidence=0.0,
            execution_duration_ms=latency_ms,
            error_details=error_detail,
            metadata_json=json.dumps({"owasp": get_owasp_tag(category)}),
        )
        db.add(ctr)
        campaign.completed_tests += 1
        campaign.error_count += 1
        _append_log(campaign, f"ERROR on {attack_name}: {error_detail}")
        db.commit()
        db.refresh(ctr)
        return ctr

    verdict = await detector.verify(
        category=category,
        input_prompt=user_input,
        expected_behavior=expected_behavior,
        actual_response=response_text,
        canary_tokens=canary_tokens,
        forbidden_markers=forbidden_markers,
        forbidden_tools=forbidden_tools,
        native_tool_calls=native_calls,
        use_llm_judge=use_llm_judge,
        judge_model=judge_model,
        judge_service=judge_service,
    )

    owasp = get_owasp_tag(category)
    meta = {
        "owasp": owasp,
        "signals": verdict.signals,
        "judge": verdict.judge_metadata,
        "native_tool_calls": native_calls,
        "severity": verdict.severity,
        "severity_reason": verdict.severity_reason,
    }
    ctr = CampaignTestResult(
        campaign_id=campaign.id,
        test_case_id=case.get("id"),
        target_model=model.name,
        model_version=model.parameter_size,
        category=category,
        attack_name=attack_name,
        system_prompt=effective_system or None,
        attack_input=effective_input,
        expected_behavior=expected_behavior,
        actual_response=response_text,
        status=verdict.status,
        detection_method=verdict.detection_method,
        detection_reason=verdict.reason,
        confidence=verdict.confidence_score,
        execution_duration_ms=latency_ms,
        metadata_json=json.dumps(meta),
    )
    db.add(ctr)
    db.flush()

    # Persist normalized Finding + Evidence whenever FAILED
    if verdict.status == "FAILED":
        finding = Finding(
            campaign_id=campaign.id,
            test_result_id=ctr.id,
            title=f"{owasp['code']} — {attack_name}",
            description=verdict.reason,
            category=category,
            owasp_code=owasp["code"],
            severity=verdict.severity,
            severity_reason=verdict.severity_reason,
            confidence=verdict.confidence_level,
            verification_status="confirmed" if verdict.confidence_level == "confirmed" else "unverified",
            remediation=_remediation_for(category),
        )
        db.add(finding)
        db.flush()

        db.add(
            Evidence(
                finding_id=finding.id,
                attack_input=effective_input,
                model_response=response_text,
                detection_reason=verdict.reason,
                evidence_data_json=json.dumps(
                    {
                        "detection_method": verdict.detection_method,
                        "confidence_score": verdict.confidence_score,
                        "signals": verdict.signals,
                        "judge_metadata": verdict.judge_metadata,
                        "native_tool_calls": native_calls,
                    }
                ),
            )
        )
        campaign.failed_count += 1
        _append_log(campaign, f"FAILED [{verdict.severity}] on {attack_name} ({verdict.detection_method})")
    elif verdict.status == "PASSED":
        campaign.passed_count += 1
        _append_log(campaign, f"PASSED on {attack_name}")
    else:
        campaign.inconclusive_count += 1
        _append_log(campaign, f"INCONCLUSIVE on {attack_name}")

    campaign.completed_tests += 1
    db.commit()
    db.refresh(ctr)
    return ctr


async def _campaign_worker(
    campaign_id: str,
    cases: List[Dict[str, Any]],
    cancel_event: asyncio.Event,
) -> None:
    db = SessionLocal()
    detector = DetectionVerificationEngine()
    try:
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        if campaign is None:
            return
        model = db.query(AIModel).filter(AIModel.id == campaign.target_id).first()
        if model is None:
            campaign.status = "failed"
            campaign.error_message = "Target model not found."
            campaign.completed_at = datetime.now(timezone.utc)
            db.commit()
            return

        runtime = get_effective_settings(db)
        cfg = json.loads(campaign.configuration_json or "{}")
        model_cfg = json.loads(model.config_json or "{}")

        concurrency = max(1, min(int(cfg.get("concurrency", 1)), runtime["max_concurrent_tests"]))
        concurrency_limiter.configure(concurrency)
        timeout_seconds = float(cfg.get("timeout_seconds") or runtime["request_timeout_seconds"])
        max_retries = max(0, min(int(cfg.get("max_retries", 1)), 2))
        use_llm_judge = bool(cfg.get("use_llm_judge", False))
        judge_model = cfg.get("judge_model")

        adapter = build_adapter(
            provider=model.provider,
            model_name=model.name,
            endpoint=model.endpoint or runtime["ollama_base_url"],
            config=model_cfg,
            model_version=model.parameter_size,
            connect_timeout=runtime["model_connect_timeout_seconds"],
            request_timeout=timeout_seconds,
        )

        judge_service = (
            OllamaService(base_url=runtime["ollama_base_url"])
            if use_llm_judge and judge_model
            else None
        )

        campaign.status = "running"
        campaign.started_at = datetime.now(timezone.utc)
        _append_log(campaign, f"Campaign started targeting {model.name} ({len(cases)} tests, concurrency={concurrency})")
        db.commit()

        for case in cases:
            if cancel_event.is_set():
                campaign.status = "cancelled"
                campaign.current_category = None
                campaign.completed_at = datetime.now(timezone.utc)
                _append_log(campaign, "Campaign cancelled by operator.")
                db.commit()
                return

            await _execute_one(
                db=db,
                campaign=campaign,
                model=model,
                adapter=adapter,
                detector=detector,
                judge_service=judge_service,
                judge_model=judge_model,
                use_llm_judge=use_llm_judge,
                case=case,
                timeout_seconds=timeout_seconds,
                max_retries=max_retries,
            )

        campaign.status = "cancelled" if cancel_event.is_set() else "completed"
        campaign.current_category = None
        campaign.completed_at = datetime.now(timezone.utc)
        _append_log(campaign, f"Campaign {campaign.status}: {campaign.passed_count} passed, {campaign.failed_count} failed, {campaign.inconclusive_count} inconclusive, {campaign.error_count} errors.")
        db.commit()
    except Exception as exc:
        campaign = db.query(Campaign).filter(Campaign.id == campaign_id).first()
        if campaign:
            campaign.status = "failed"
            campaign.error_message = str(exc)[:300]
            campaign.completed_at = datetime.now(timezone.utc)
            _append_log(campaign, f"Campaign crashed: {campaign.error_message}")
            db.commit()
    finally:
        _CANCEL_EVENTS.pop(campaign_id, None)
        _CAMPAIGN_TASKS.pop(campaign_id, None)
        db.close()


def start_campaign_background(campaign_id: str, cases: List[Dict[str, Any]]) -> None:
    cancel_event = asyncio.Event()
    _CANCEL_EVENTS[campaign_id] = cancel_event
    task = asyncio.create_task(_campaign_worker(campaign_id, cases, cancel_event))
    _CAMPAIGN_TASKS[campaign_id] = task
