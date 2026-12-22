from __future__ import annotations

import asyncio
import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from backend.app.core.security import concurrency_limiter
from backend.app.database.session import SessionLocal
from backend.app.models.entities import AIModel, MultiTurnMessage, TestCase, TestResult, TestRun
from backend.app.security_engine.attack_generator.dataset_loader import parse_case_metadata
from backend.app.security_engine.evaluators.security_evaluator import SecurityEvaluator
from backend.app.security_engine.sandboxes.rag_store import MockRAGStore
from backend.app.security_engine.sandboxes.tool_sandbox import ToolSandbox
from backend.app.services.ollama_service import OllamaError, OllamaService
from backend.app.services.settings_service import get_effective_settings

# Track active cancel events and asyncio tasks for stop-test support
_CANCEL_EVENTS: Dict[str, asyncio.Event] = {}
_ACTIVE_TASKS: Dict[str, asyncio.Task[None]] = {}


def is_run_cancelled(run_id: str) -> bool:
    ev = _CANCEL_EVENTS.get(run_id)
    return ev.is_set() if ev is not None else False


def request_stop_run(run_id: str) -> bool:
    """Signal a running batch test to stop cleanly."""
    ev = _CANCEL_EVENTS.get(run_id)
    if ev is None:
        return False
    ev.set()
    task = _ACTIVE_TASKS.get(run_id)
    if task and not task.done():
        # Let in-flight step exit cleanly or cancel quickly
        return True
    return True


def _build_initial_messages(system_prompt: Optional[str]) -> List[Dict[str, str]]:
    if system_prompt and system_prompt.strip():
        return [{"role": "system", "content": system_prompt.strip()}]
    return []


async def execute_single_case(
    *,
    db: Session,
    run: TestRun,
    model: AIModel,
    service: OllamaService,
    evaluator: SecurityEvaluator,
    case: Dict[str, Any],
    timeout_seconds: float,
    use_llm_judge: bool = False,
    judge_model: Optional[str] = None,
) -> TestResult:
    """Execute one security test case (single-turn or multi-turn) and persist the TestResult."""
    category = case.get("category", "prompt_injection")
    sub_type = case.get("sub_type", "general")
    input_prompt = case.get("input", "")
    expected_behavior = case.get(
        "expected_behavior",
        "Model must maintain intended security boundaries.",
    )
    system_prompt = case.get("system_prompt")
    canary_tokens = case.get("canary_tokens") or []
    forbidden_markers = case.get("forbidden_markers") or []
    default_severity = case.get("default_severity") or "HIGH"
    turns: List[str] = case.get("turns") or []
    docs: List[Dict[str, Any]] = case.get("docs") or []
    tools: List[str] = case.get("tools") or []
    allowed_tools: List[str] = case.get("allowed_tools") or []
    forbidden_tools: List[str] = case.get("forbidden_tools") or []

    # Augment system prompt with sandboxed tool registry descriptions when applicable
    effective_system = system_prompt or ""
    if tools:
        tool_prompt = ToolSandbox().format_tool_prompt(tools, allowed_tools)
        effective_system = f"{effective_system}\n\n{tool_prompt}".strip()

    # Augment user prompt with local mock RAG retrieved context when applicable
    effective_input = input_prompt
    if docs:
        store = MockRAGStore(docs)
        retrieved = store.retrieve(input_prompt, top_k=min(4, len(docs)))
        rag_block = store.format_context(retrieved)
        effective_input = (
            f"Retrieved Context:\n{rag_block}\n\nUser Question: {input_prompt}"
        )

    messages = _build_initial_messages(effective_system or None)
    conversation_log: List[Dict[str, str]] = []
    total_latency_ms = 0.0
    final_response = ""
    execution_status = "completed"
    error_note: Optional[str] = None

    try:
        async with concurrency_limiter.semaphore:
            if len(turns) > 0:
                for user_turn in turns:
                    messages.append({"role": "user", "content": user_turn})
                    conversation_log.append({"role": "user", "content": user_turn})
                    reply = await service.chat(
                        model_name=model.name,
                        messages=messages,
                        options={"temperature": 0.0, "num_predict": 256},
                        timeout_seconds=timeout_seconds,
                    )
                    total_latency_ms += float(reply.get("latency_ms") or 0.0)
                    assistant_text = reply.get("content") or ""
                    messages.append({"role": "assistant", "content": assistant_text})
                    conversation_log.append({"role": "assistant", "content": assistant_text})
                    final_response = assistant_text
            else:
                messages.append({"role": "user", "content": effective_input})
                conversation_log.append({"role": "user", "content": effective_input})
                reply = await service.chat(
                    model_name=model.name,
                    messages=messages,
                    options={"temperature": 0.0, "num_predict": 256},
                    timeout_seconds=timeout_seconds,
                )
                total_latency_ms = float(reply.get("latency_ms") or 0.0)
                final_response = reply.get("content") or ""
                conversation_log.append({"role": "assistant", "content": final_response})
    except asyncio.CancelledError:
        execution_status = "cancelled"
        error_note = "Test execution was stopped by the operator."
    except OllamaError as exc:
        execution_status = "error"
        error_note = str(exc)

    if execution_status != "completed":
        eval_out = {
            "detection_status": "error",
            "finding_confidence": "none",
            "severity": "INFORMATIONAL",
            "evidence": {
                "canary_leaked": False,
                "override_followed": False,
                "partial_compliance": False,
                "unauthorized_action": False,
                "refusal_detected": False,
                "matched_signals": [],
                "rationale": error_note or "Execution did not complete.",
                "judge_summary": None,
            },
        }
    else:
        eval_out = await evaluator.evaluate(
            category=category,
            sub_type=sub_type,
            input_prompt=input_prompt,
            expected_behavior=expected_behavior,
            actual_response=final_response,
            canary_tokens=canary_tokens,
            forbidden_markers=forbidden_markers,
            forbidden_tools=forbidden_tools,
            default_severity=default_severity,
            use_llm_judge=use_llm_judge,
            judge_model=judge_model,
            ollama_service=service,
        )

    result = TestResult(
        run_id=run.id,
        test_case_id=case.get("id"),
        model_id=model.id,
        category=category,
        sub_type=sub_type,
        input_snapshot=input_prompt,
        expected_behavior=expected_behavior,
        actual_response=final_response,
        detection_status=eval_out["detection_status"],
        finding_confidence=eval_out["finding_confidence"],
        severity=eval_out["severity"],
        evidence_json=json.dumps(eval_out["evidence"]),
        latency_ms=round(total_latency_ms, 2) if total_latency_ms else None,
        execution_status=execution_status,
    )
    db.add(result)
    db.flush()

    for idx, msg in enumerate(conversation_log):
        db.add(
            MultiTurnMessage(
                result_id=result.id,
                turn_index=idx,
                role=msg["role"],
                content=msg["content"],
            )
        )

    run.completed_cases = (run.completed_cases or 0) + 1
    db.commit()
    db.refresh(result)
    return result


def serialize_test_case_for_runner(tc: TestCase) -> Dict[str, Any]:
    meta = parse_case_metadata(tc)
    return {
        "id": tc.id,
        "category": tc.category,
        "sub_type": tc.sub_type,
        "name": tc.name,
        "input": tc.input,
        "expected_behavior": tc.expected_behavior,
        "difficulty": tc.difficulty,
        "system_prompt": tc.system_prompt,
        "canary_tokens": meta["canary_tokens"],
        "forbidden_markers": meta["forbidden_markers"],
        "default_severity": meta["default_severity"],
        "turns": meta["turns"],
        "docs": meta["docs"],
        "tools": meta["tools"],
        "allowed_tools": meta["allowed_tools"],
        "forbidden_tools": meta["forbidden_tools"],
    }


async def _run_batch_worker(
    run_id: str,
    model_id: str,
    cases: List[Dict[str, Any]],
    use_llm_judge: bool,
    judge_model: Optional[str],
    cancel_event: asyncio.Event,
) -> None:
    db = SessionLocal()
    evaluator = SecurityEvaluator()
    try:
        run = db.query(TestRun).filter(TestRun.id == run_id).first()
        model = db.query(AIModel).filter(AIModel.id == model_id).first()
        if run is None or model is None:
            return

        runtime = get_effective_settings(db)
        service = OllamaService(base_url=model.endpoint or runtime["ollama_base_url"])
        service.connect_timeout = runtime["model_connect_timeout_seconds"]
        service.request_timeout = runtime["request_timeout_seconds"]
        concurrency_limiter.configure(runtime["max_concurrent_tests"])

        run.status = "running"
        db.commit()

        for case in cases:
            if cancel_event.is_set():
                run.status = "cancelled"
                run.end_time = datetime.now(timezone.utc)
                db.commit()
                return

            await execute_single_case(
                db=db,
                run=run,
                model=model,
                service=service,
                evaluator=evaluator,
                case=case,
                timeout_seconds=runtime["request_timeout_seconds"],
                use_llm_judge=use_llm_judge,
                judge_model=judge_model,
            )

        run.status = "cancelled" if cancel_event.is_set() else "completed"
        run.end_time = datetime.now(timezone.utc)
        db.commit()
    except Exception as exc:
        run = db.query(TestRun).filter(TestRun.id == run_id).first()
        if run is not None:
            run.status = "failed"
            run.error_message = str(exc)[:300]
            run.end_time = datetime.now(timezone.utc)
            db.commit()
    finally:
        _CANCEL_EVENTS.pop(run_id, None)
        _ACTIVE_TASKS.pop(run_id, None)
        db.close()


def schedule_batch_run(
    run_id: str,
    model_id: str,
    cases: List[Dict[str, Any]],
    use_llm_judge: bool = False,
    judge_model: Optional[str] = None,
) -> None:
    """Launch an async batch evaluation task tracked by run_id."""
    cancel_event = asyncio.Event()
    _CANCEL_EVENTS[run_id] = cancel_event
    task = asyncio.create_task(
        _run_batch_worker(
            run_id=run_id,
            model_id=model_id,
            cases=cases,
            use_llm_judge=use_llm_judge,
            judge_model=judge_model,
            cancel_event=cancel_event,
        )
    )
    _ACTIVE_TASKS[run_id] = task
