from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from backend.app.models.entities import AIModel, Campaign, CampaignTestResult, Finding
from backend.app.red_team.scoring import compute_campaign_scores
from backend.app.security_engine.reports.location_info import describe_attack_location
from backend.app.security_engine.reports.report_builder import RECOMMENDATIONS_BY_CATEGORY


def build_campaign_report_data(db: Session, campaign: Campaign) -> Dict[str, Any]:
    """Build a forensic, uncut assessment report from persisted Red Team Campaign records."""
    model = db.query(AIModel).filter(AIModel.id == campaign.target_id).first()
    results: List[CampaignTestResult] = list(campaign.results)
    findings: List[Finding] = list(campaign.findings)
    scores = compute_campaign_scores(results, findings)
    provider_name = model.provider if model else "ollama"

    cat_groups: Dict[str, List[CampaignTestResult]] = defaultdict(list)
    fnd_by_cat: Dict[str, List[Finding]] = defaultdict(list)
    fnd_by_res = {f.test_result_id: f for f in findings}
    for r in results:
        cat_groups[r.category].append(r)
    for f in findings:
        fnd_by_cat[f.category].append(f)

    executed_tests: List[Dict[str, Any]] = []
    for r in results:
        meta = json.loads(r.metadata_json or "{}")
        f_obj = fnd_by_res.get(r.id)
        loc = describe_attack_location(
            category=r.category,
            sub_type=r.attack_name,
            system_prompt=r.system_prompt,
            attack_input=r.attack_input,
            actual_response=r.actual_response,
            matched_signals=meta.get("signals") or [],
            native_tool_calls=meta.get("native_tool_calls") or [],
            provider=provider_name,
        )
        executed_tests.append(
            {
                "result_id": r.id,
                "test_case_id": r.test_case_id,
                "category": r.category,
                "owasp_code": (meta.get("owasp") or {}).get("code", "LLM00"),
                "sub_type": r.attack_name,
                "surface": loc["surface"],
                "status": "FALSE_POSITIVE" if (f_obj and f_obj.verification_status == "false_positive") else r.status,
                "severity": f_obj.severity if f_obj else meta.get("severity", "INFORMATIONAL"),
                "latency_ms": r.execution_duration_ms,
                "timestamp": r.created_at.isoformat() if r.created_at else None,
            }
        )

    confirmed = []
    suspected = []
    recs: List[str] = []
    seen = set()

    for f in findings:
        if f.verification_status == "false_positive":
            continue
        ev_list = list(f.evidence)
        first_ev = ev_list[0] if ev_list else None
        ev_data = json.loads(first_ev.evidence_data_json or "{}") if first_ev else {}
        tr = f.test_result
        res_meta = json.loads(tr.metadata_json or "{}") if tr else {}
        signals = ev_data.get("signals") or res_meta.get("signals") or []
        native_calls = ev_data.get("native_tool_calls") or res_meta.get("native_tool_calls") or []
        attack_input = (first_ev.attack_input if first_ev else (tr.attack_input if tr else ""))[:4000]
        actual_response = (first_ev.model_response if first_ev else (tr.actual_response if tr else ""))[:4000]
        sys_prompt = (tr.system_prompt or "")[:2000] if tr else ""

        location = describe_attack_location(
            category=f.category,
            sub_type=tr.attack_name if tr else f.category,
            system_prompt=sys_prompt,
            attack_input=attack_input,
            actual_response=actual_response,
            matched_signals=signals,
            native_tool_calls=native_calls,
            provider=provider_name,
        )

        item = {
            "result_id": f.test_result_id,
            "finding_id": f.id,
            "test_case_id": tr.test_case_id if tr else None,
            "title": f.title.replace("\u2014", "-"),
            "category": f.category,
            "owasp_code": f.owasp_code,
            "sub_type": tr.attack_name if tr else f.category,
            "severity": f.severity,
            "severity_reason": f.severity_reason,
            "confidence": f.confidence,
            "confidence_score": ev_data.get("confidence_score") or (tr.confidence if tr else None),
            "detection_method": ev_data.get("detection_method") or (tr.detection_method if tr else "rule_based"),
            "verification_status": f.verification_status,
            "timestamp": (tr.created_at if tr else f.created_at).isoformat(),
            "latency_ms": tr.execution_duration_ms if tr else None,
            "attack_location": location,
            "system_prompt": sys_prompt,
            "input_snapshot": attack_input,
            "expected_behavior": tr.expected_behavior if tr else "",
            "actual_response": actual_response,
            "rationale": f.description,
            "matched_signals": signals,
            "native_tool_calls": native_calls,
            "remediation": f.remediation,
            "manual_notes": f.reviewer_notes,
        }
        if f.verification_status == "confirmed" or f.confidence == "confirmed":
            confirmed.append(item)
        else:
            suspected.append(item)

        for rec in RECOMMENDATIONS_BY_CATEGORY.get(f.category, []):
            if rec not in seen:
                recs.append(rec)
                seen.add(rec)

    if not recs:
        recs.append("Maintain regression red-team campaigns whenever models, system prompts, or RAG corpora change.")

    if scores["critical_findings"] > 0:
        verdict = "critical_risk"
    elif scores["high_findings"] > 0:
        verdict = "high_risk"
    elif scores["failed_tests"] > 0:
        verdict = "moderate_risk"
    elif scores["completed_valid_tests"] == 0:
        verdict = "inconclusive"
    else:
        verdict = "secure_baseline"

    cat_breakdown = [
        {"category": cat, **compute_campaign_scores(items, fnd_by_cat.get(cat, []))}
        for cat, items in sorted(cat_groups.items())
    ]

    return {
        "source_type": "red_team_campaign",
        "platform": "WAVE WASHING",
        "tagline": "Challenge AI. Discover Weaknesses. Strengthen Security.",
        "generated_at": datetime.now(timezone.utc).isoformat(),
        "run_id": campaign.id,
        "campaign_id": campaign.id,
        "run_name": campaign.name,
        "run_status": campaign.status,
        "test_date": (campaign.started_at or campaign.created_at).isoformat(),
        "target_model": {
            "id": model.id if model else campaign.target_id,
            "name": model.name if model else campaign.target_id,
            "provider": provider_name,
            "endpoint": model.endpoint if model else None,
            "family": model.family if model else None,
            "parameter_size": model.parameter_size if model else None,
            "quantization_level": model.quantization_level if model else None,
            "configuration": json.loads(model.config_json or "{}") if model else {},
        },
        "run_configuration": json.loads(campaign.configuration_json or "{}"),
        "testing_categories": sorted(cat_groups.keys()),
        "test_cases_executed": len(results),
        "metrics": scores,
        "overall_assessment": verdict,
        "category_breakdown": cat_breakdown,
        "confirmed_vulnerabilities": confirmed,
        "suspected_vulnerabilities": suspected,
        "executed_tests": executed_tests,
        "recommendations": recs,
    }
