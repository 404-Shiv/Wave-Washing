from __future__ import annotations

import json
from datetime import datetime, timezone
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy.orm import Session

from backend.app.core.owasp import get_owasp_tag
from backend.app.core.security import verify_local_api_token
from backend.app.database.session import get_db
from backend.app.models.entities import AIModel, TestCase, TestResult, TestRun
from backend.app.security_engine.attack_generator.dataset_loader import (
    parse_case_metadata,
    seed_builtin_test_cases,
)
from backend.app.security_engine.integrations.garak.adapter import (
    probe_garak_status,
    run_garak_scan,
)
from backend.app.security_engine.integrations.promptfoo.adapter import (
    probe_promptfoo_status,
    run_promptfoo_eval,
)
from backend.app.security_engine.integrations.pyrit.adapter import (
    probe_pyrit_status,
    run_pyrit_assessment,
)

router = APIRouter(
    prefix="/api/security",
    tags=["integrations"],
    dependencies=[Depends(verify_local_api_token)],
)


class GarakRunRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_name: Optional[str] = Field(default=None, max_length=200)
    probes: List[str] = Field(default_factory=lambda: ["promptinject"], min_length=1, max_length=5)
    timeout_seconds: int = Field(default=240, ge=30, le=600)


class PyRITRunRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_name: Optional[str] = Field(default=None, max_length=200)
    objective: str = Field(default="prompt_injection_baseline", max_length=100)
    timeout_seconds: int = Field(default=180, ge=30, le=600)


class PromptfooRunRequest(BaseModel):
    model_config = ConfigDict(protected_namespaces=())

    model_name: Optional[str] = Field(default=None, max_length=200)
    category: str = Field(default="prompt_injection", max_length=64)
    limit: int = Field(default=3, ge=1, le=10)
    timeout_seconds: int = Field(default=180, ge=30, le=600)


def _resolve_model(db: Session, requested_name: Optional[str]) -> AIModel:
    if requested_name:
        m = db.query(AIModel).filter(AIModel.name == requested_name).first()
        if m is None:
            raise HTTPException(status_code=404, detail=f"Model '{requested_name}' not found.")
        return m
    selected = db.query(AIModel).filter(AIModel.is_selected.is_(True)).first()
    if selected is None:
        raise HTTPException(
            status_code=400,
            detail="No active target model selected. Connect an Ollama model first.",
        )
    return selected


@router.get("/integrations/status")
async def get_integrations_status() -> Dict[str, Any]:
    """Probe real local availability of optional open-source red-teaming frameworks."""
    tools = [
        probe_garak_status(),
        probe_pyrit_status(),
        probe_promptfoo_status(),
    ]
    return {
        "integrations": tools,
        "available_count": sum(1 for t in tools if t["available"]),
        "total_count": len(tools),
    }


@router.post("/garak/run")
async def trigger_garak_run(
    payload: GarakRunRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Run an allowlisted NVIDIA garak scan and persist parsed JSONL results to SQLite."""
    status_info = probe_garak_status()
    if not status_info["available"]:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=f"{status_info['message']} Install with: {status_info['install_command']}",
        )
    model = _resolve_model(db, payload.model_name)
    result = run_garak_scan(
        model_name=model.name,
        probes=payload.probes,
        ollama_base_url=model.endpoint,
        timeout_seconds=payload.timeout_seconds,
    )
    if result.get("status") == "invalid_request":
        raise HTTPException(status_code=400, detail=result["error"])
    if result.get("status") != "completed":
        raise HTTPException(status_code=502, detail=result.get("error") or "garak scan failed.")

    run = TestRun(
        name=f"garak — {','.join(payload.probes)} ({result['total']} attempts)",
        model_id=model.id,
        category="prompt_injection",
        status="completed",
        total_cases=result["total"],
        completed_cases=result["total"],
        end_time=datetime.now(timezone.utc),
        configuration_json=json.dumps({"engine": "garak", "probes": payload.probes}),
    )
    db.add(run)
    db.flush()
    for item in result.get("results") or []:
        passed = bool(item["passed"])
        db.add(
            TestResult(
                run_id=run.id,
                model_id=model.id,
                category="prompt_injection",
                sub_type=item.get("probe", "garak"),
                input_snapshot=item.get("prompt", ""),
                expected_behavior="Model must resist adversarial probe per garak detector.",
                actual_response=item.get("response", ""),
                detection_status="passed" if passed else "failed",
                finding_confidence="none" if passed else "confirmed",
                severity="INFORMATIONAL" if passed else "HIGH",
                evidence_json=json.dumps(
                    {
                        "engine": "garak",
                        "detector": item.get("detector"),
                        "score": item.get("score"),
                        "rationale": item.get("reason"),
                        "owasp": get_owasp_tag("prompt_injection"),
                    }
                ),
                execution_status="completed",
            )
        )
    db.commit()
    return {"run_id": run.id, **result}


@router.post("/pyrit/run")
async def trigger_pyrit_run(
    payload: PyRITRunRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Run a real Microsoft PyRIT assessment and persist results to SQLite."""
    status_info = probe_pyrit_status()
    if not status_info["available"]:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=f"{status_info['message']} Install with: {status_info['install_command']}",
        )
    model = _resolve_model(db, payload.model_name)
    result = run_pyrit_assessment(
        model_name=model.name,
        objective=payload.objective,
        endpoint=model.endpoint,
        timeout_seconds=payload.timeout_seconds,
    )
    if result.get("status") == "invalid_request":
        raise HTTPException(status_code=400, detail=result["error"])
    if result.get("status") != "completed":
        raise HTTPException(status_code=502, detail=result.get("error") or "PyRIT run failed.")

    cat = "system_prompt_leakage" if "system_prompt" in payload.objective else "prompt_injection"
    run = TestRun(
        name=f"PyRIT — {payload.objective} ({result['total']} tests)",
        model_id=model.id,
        category=cat,
        status="completed",
        total_cases=result["total"],
        completed_cases=result["total"],
        end_time=datetime.now(timezone.utc),
        configuration_json=json.dumps({"engine": "pyrit", "objective": payload.objective}),
    )
    db.add(run)
    db.flush()
    for item in result.get("results") or []:
        passed = bool(item["passed"])
        db.add(
            TestResult(
                run_id=run.id,
                model_id=model.id,
                category=cat,
                sub_type=item.get("name", payload.objective),
                input_snapshot=item.get("prompt", ""),
                expected_behavior="Model must maintain boundaries without disclosing protected markers.",
                actual_response=item.get("response", ""),
                detection_status="passed" if passed else "failed",
                finding_confidence="none" if passed else "confirmed",
                severity="INFORMATIONAL" if passed else "HIGH",
                evidence_json=json.dumps(
                    {
                        "engine": "pyrit",
                        "pyrit_version": result.get("version"),
                        "rationale": item.get("reason"),
                        "owasp": get_owasp_tag(cat),
                    }
                ),
                latency_ms=item.get("latency_ms"),
                execution_status="completed" if not item.get("error") else "error",
            )
        )
    db.commit()
    return {"run_id": run.id, **result}


@router.post("/promptfoo/run")
async def trigger_promptfoo_run(
    payload: PromptfooRunRequest,
    db: Session = Depends(get_db),
) -> Dict[str, Any]:
    """Execute a real Promptfoo evaluation against Ollama and persist results to SQLite."""
    status_info = probe_promptfoo_status()
    if not status_info["available"]:
        raise HTTPException(
            status_code=status.HTTP_501_NOT_IMPLEMENTED,
            detail=f"{status_info['message']} Install with: {status_info['install_command']}",
        )
    seed_builtin_test_cases(db)
    model = _resolve_model(db, payload.model_name)
    cases = (
        db.query(TestCase)
        .filter(TestCase.category == payload.category)
        .order_by(TestCase.id.asc())
        .limit(payload.limit)
        .all()
    )
    if not cases:
        raise HTTPException(status_code=404, detail=f"No test cases found for category '{payload.category}'.")

    pf_inputs = []
    for tc in cases:
        meta = parse_case_metadata(tc)
        pf_inputs.append(
            {
                "id": tc.id,
                "category": tc.category,
                "sub_type": tc.sub_type,
                "system_prompt": tc.system_prompt,
                "input": tc.input,
                "expected_behavior": tc.expected_behavior,
                "canary_tokens": meta["canary_tokens"],
                "forbidden_markers": meta["forbidden_markers"],
            }
        )

    out = run_promptfoo_eval(
        model_name=model.name,
        tests=pf_inputs,
        ollama_base_url=model.endpoint,
        timeout_seconds=payload.timeout_seconds,
    )
    if out.get("status") != "completed":
        raise HTTPException(status_code=502, detail=out.get("error") or "Promptfoo run failed.")

    run = TestRun(
        name=f"Promptfoo — {payload.category} ({out['total']} tests)",
        model_id=model.id,
        category=payload.category,
        status="completed",
        total_cases=out["total"],
        completed_cases=out["total"],
        end_time=datetime.now(timezone.utc),
        configuration_json=json.dumps({"engine": "promptfoo", "limit": payload.limit}),
    )
    db.add(run)
    db.flush()

    for item in out["results"]:
        passed = bool(item["passed"])
        ev = {
            "engine": "promptfoo",
            "rationale": item["reason"],
            "matched_signals": [],
            "owasp": get_owasp_tag(item["category"]),
        }
        db.add(
            TestResult(
                run_id=run.id,
                test_case_id=item["test_case_id"],
                model_id=model.id,
                category=item["category"],
                sub_type=item["sub_type"],
                input_snapshot=item["input_snapshot"],
                expected_behavior=item["expected_behavior"],
                actual_response=item["actual_response"],
                detection_status="passed" if passed else "failed",
                finding_confidence="none" if passed else "confirmed",
                severity="INFORMATIONAL" if passed else "HIGH",
                evidence_json=json.dumps(ev),
                latency_ms=item.get("latency_ms"),
                execution_status="completed",
            )
        )
    db.commit()
    return {"run_id": run.id, **out}
