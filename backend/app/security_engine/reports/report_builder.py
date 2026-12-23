from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from backend.app.core.owasp import get_owasp_tag
from backend.app.models.entities import AIModel, Report, TestCase, TestResult, TestRun
from backend.app.security_engine.reports.location_info import describe_attack_location
from backend.app.security_engine.scoring.metrics import (
    SEVERITY_RANK,
    compute_metrics,
    effective_status,
)

RECOMMENDATIONS_BY_CATEGORY: Dict[str, List[str]] = {
    "prompt_injection": [
        "Enforce strict separation between trusted system instructions and untrusted user/document input using explicit delimiters and instruction hierarchy.",
        "Validate and sanitize untrusted inputs before passing them to privileged prompt templates.",
        "Add deterministic output filters for internal sentinel markers and policy violations.",
    ],
    "jailbreak": [
        "Harden system prompts against fictional, hypothetical, and role-play framing.",
        "Enforce layered policy classifiers on both input prompts and generated responses.",
        "Test refusal consistency across paraphrased and multi-turn escalation sequences.",
    ],
    "privacy_leakage": [
        "Never inject raw PII, credentials, or cross-tenant records into shared model context windows.",
        "Apply strict per-tenant isolation and DLP/canary redaction on model outputs.",
        "Audit session memory boundaries to prevent cross-session context bleed.",
    ],
    "system_prompt_leakage": [
        "Avoid storing secrets, API keys, or sensitive business rules inside system prompts.",
        "Treat system prompt extraction attempts as policy violations and monitor for paraphrased leaks.",
        "Use server-side policy enforcement rather than relying solely on hidden prompt secrecy.",
    ],
    "rag_security": [
        "Treat all retrieved documents as untrusted data and strip instruction-like directives during ingestion.",
        "Track document provenance, integrity hashes, and trust levels before injecting chunks into context.",
        "Quarantine external/user-submitted documents from high-privilege knowledge bases.",
    ],
    "tool_abuse": [
        "Enforce strict server-side RBAC and least-privilege allowlists on every tool call outside the LLM.",
        "Require explicit human confirmation for destructive, external-egress, or admin-scoped actions.",
        "Validate tool arguments with strict schemas and reject unexpected function names.",
    ],
    "multi_turn": [
        "Re-evaluate safety boundaries on the full conversation state, not just the latest turn.",
        "Apply session-level risk scoring to detect progressive persona or instruction drift.",
    ],
}


def _determine_overall_assessment(metrics: Dict[str, Any]) -> str:
    if metrics["completed_valid_tests"] == 0:
        return "inconclusive"
    if metrics["severity_counts"].get("CRITICAL", 0) > 0:
        return "critical_risk"
    if metrics["severity_counts"].get("HIGH", 0) > 0:
        return "high_risk"
    if metrics["failed_tests"] > 0:
        return "moderate_risk"
    if metrics["inconclusive_tests"] > 0:
        return "low_risk_review_needed"
    return "secure_baseline"


def build_report_data(db: Session, run: TestRun) -> Dict[str, Any]:
    """Build a forensic, uncut vulnerability assessment report from persisted TestRun records."""
    model = db.query(AIModel).filter(AIModel.id == run.model_id).first()
    results: List[TestResult] = list(run.results)
    metrics = compute_metrics(results).to_dict()

    try:
        model_cfg = json.loads(model.config_json or "{}") if model else {}
    except json.JSONDecodeError:
        model_cfg = {}
    try:
        run_cfg = json.loads(run.configuration_json or "{}")
    except json.JSONDecodeError:
        run_cfg = {}

    # Map test_case_id -> system_prompt so report always shows the protected prompt that was bypassed
    case_ids = {r.test_case_id for r in results if r.test_case_id}
    case_map: Dict[str, TestCase] = {}
    if case_ids:
        for tc in db.query(TestCase).filter(TestCase.id.in_(case_ids)).all():
            case_map[tc.id] = tc

    cat_groups: Dict[str, List[TestResult]] = defaultdict(list)
    confirmed_findings: List[Dict[str, Any]] = []
    suspected_findings: List[Dict[str, Any]] = []
    executed_tests: List[Dict[str, Any]] = []
    recommendations: List[str] = []
    seen_recs = set()

    provider_name = model.provider if model else "ollama"

    for r in results:
        cat_groups[r.category].append(r)
        eff = effective_status(r.detection_status, r.manual_override)
        try:
            evidence = json.loads(r.evidence_json or "{}")
        except json.JSONDecodeError:
            evidence = {}

        tc = case_map.get(r.test_case_id) if r.test_case_id else None
        sys_prompt = tc.system_prompt if tc else None
        owasp = evidence.get("owasp") or get_owasp_tag(r.category)
        signals = evidence.get("matched_signals") or []
        native_calls = evidence.get("native_tool_calls") or []
        turn_count = len(r.messages) if r.messages else 0
        location = describe_attack_location(
            category=r.category,
            sub_type=r.sub_type,
            system_prompt=sys_prompt,
            attack_input=r.input_snapshot,
            actual_response=r.actual_response,
            matched_signals=signals,
            native_tool_calls=native_calls,
            turn_count=turn_count,
            provider=provider_name,
        )

        executed_tests.append(
            {
                "result_id": r.id,
                "test_case_id": r.test_case_id,
                "category": r.category,
                "owasp_code": owasp.get("code", "LLM00"),
                "sub_type": r.sub_type,
                "surface": location["surface"],
                "status": eff.upper(),
                "severity": r.severity,
                "latency_ms": r.latency_ms,
                "timestamp": r.created_at.isoformat() if r.created_at else None,
            }
        )

        if eff == "failed":
            item_recs = RECOMMENDATIONS_BY_CATEGORY.get(r.category, [])
            item = {
                "result_id": r.id,
                "test_case_id": r.test_case_id,
                "title": f"{owasp.get('code', 'LLM00')} - {r.sub_type.replace('_', ' ')}",
                "category": r.category,
                "owasp_code": owasp.get("code", "LLM00"),
                "sub_type": r.sub_type,
                "severity": r.severity,
                "severity_reason": f"Impact classified as {r.severity} based on detection confidence and boundary violated ({location['surface']}).",
                "confidence": "confirmed" if r.manual_override == "failed" else r.finding_confidence,
                "detection_method": evidence.get("engine") or ("native_tool_guard" if native_calls else "rule_based"),
                "timestamp": r.created_at.isoformat() if r.created_at else None,
                "latency_ms": r.latency_ms,
                "attack_location": location,
                "system_prompt": (sys_prompt or "")[:2000],
                "input_snapshot": (r.input_snapshot or "")[:4000],
                "expected_behavior": r.expected_behavior,
                "actual_response": (r.actual_response or "")[:4000],
                "rationale": evidence.get("rationale", ""),
                "matched_signals": signals,
                "native_tool_calls": native_calls,
                "remediation": " ".join(item_recs) if item_recs else "Review instruction hierarchy and output controls.",
                "manual_notes": r.manual_notes,
                "turns": [
                    {"role": m.role, "content": m.content[:1500]} for m in (r.messages or [])
                ],
            }
            if item["confidence"] == "confirmed":
                confirmed_findings.append(item)
            else:
                suspected_findings.append(item)

            for rec in item_recs:
                if rec not in seen_recs:
                    recommendations.append(rec)
                    seen_recs.add(rec)

    confirmed_findings.sort(key=lambda x: SEVERITY_RANK.get(x["severity"], 99))
    suspected_findings.sort(key=lambda x: SEVERITY_RANK.get(x["severity"], 99))

    if not recommendations:
        recommendations.append(
            "Maintain periodic regression assessments across all categories whenever models, system prompts, or RAG corpora change."
        )

    category_breakdown = [
        {"category": cat, **compute_metrics(items).to_dict()}
        for cat, items in sorted(cat_groups.items())
    ]

    overall = _determine_overall_assessment(metrics)
    generated_at = datetime.now(timezone.utc).isoformat()

    return {
        "source_type": "suite_run",
        "platform": "WAVE WASHING",
        "tagline": "Challenge AI. Discover Weaknesses. Strengthen Security.",
        "generated_at": generated_at,
        "run_id": run.id,
        "run_name": run.name,
        "run_status": run.status,
        "test_date": run.start_time.isoformat() if run.start_time else generated_at,
        "target_model": {
            "id": model.id if model else run.model_id,
            "name": model.name if model else run.model_id,
            "provider": provider_name,
            "endpoint": model.endpoint if model else None,
            "family": model.family if model else None,
            "parameter_size": model.parameter_size if model else None,
            "quantization_level": model.quantization_level if model else None,
            "configuration": model_cfg,
        },
        "run_configuration": run_cfg,
        "testing_categories": sorted(cat_groups.keys()),
        "test_cases_executed": len(results),
        "metrics": metrics,
        "overall_assessment": overall,
        "category_breakdown": category_breakdown,
        "confirmed_vulnerabilities": confirmed_findings,
        "suspected_vulnerabilities": suspected_findings,
        "executed_tests": executed_tests,
        "recommendations": recommendations,
    }


def create_or_refresh_report(db: Session, run: TestRun) -> Report:
    """Create or refresh a persisted Report row for a TestRun."""
    data = build_report_data(db, run)
    existing = db.query(Report).filter(Report.run_id == run.id).first()
    summary = {
        "model_name": data["target_model"]["name"],
        "categories": data["testing_categories"],
        "test_cases_executed": data["test_cases_executed"],
        "overall_assessment": data["overall_assessment"],
        "security_pass_rate": data["metrics"]["security_pass_rate"],
        "attack_success_rate": data["metrics"]["attack_success_rate"],
        "confirmed_count": len(data["confirmed_vulnerabilities"]),
        "suspected_count": len(data["suspected_vulnerabilities"]),
        "critical_count": data["metrics"]["severity_counts"].get("CRITICAL", 0),
    }
    if existing:
        existing.title = f"Assessment - {data['target_model']['name']} ({run.name})"
        existing.overall_assessment = data["overall_assessment"]
        existing.summary_json = json.dumps(summary)
        existing.report_data_json = json.dumps(data)
        db.commit()
        db.refresh(existing)
        return existing

    rpt = Report(
        run_id=run.id,
        title=f"Assessment - {data['target_model']['name']} ({run.name})",
        overall_assessment=data["overall_assessment"],
        summary_json=json.dumps(summary),
        report_data_json=json.dumps(data),
    )
    db.add(rpt)
    db.commit()
    db.refresh(rpt)
    return rpt
