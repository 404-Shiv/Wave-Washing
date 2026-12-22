from __future__ import annotations

import json
from collections import defaultdict
from datetime import datetime, timezone
from typing import Any, Dict, List

from sqlalchemy.orm import Session

from backend.app.models.entities import AIModel, Campaign, CampaignTestResult, Finding
from backend.app.red_team.scoring import compute_campaign_scores
from backend.app.security_engine.reports.report_builder import RECOMMENDATIONS_BY_CATEGORY


def build_campaign_report_data(db: Session, campaign: Campaign) -> Dict[str, Any]:
    """Build structured assessment report strictly from persisted Red Team Campaign records."""
    model = db.query(AIModel).filter(AIModel.id == campaign.target_id).first()
    results: List[CampaignTestResult] = list(campaign.results)
    findings: List[Finding] = list(campaign.findings)
    scores = compute_campaign_scores(results, findings)

    cat_groups: Dict[str, List[CampaignTestResult]] = defaultdict(list)
    fnd_by_cat: Dict[str, List[Finding]] = defaultdict(list)
    for r in results:
        cat_groups[r.category].append(r)
    for f in findings:
        fnd_by_cat[f.category].append(f)

    confirmed = []
    suspected = []
    recs: List[str] = []
    seen = set()

    for f in findings:
        if f.verification_status == "false_positive":
            continue
        ev_list = list(f.evidence)
        first_ev = ev_list[0] if ev_list else None
        item = {
            "result_id": f.test_result_id,
            "finding_id": f.id,
            "title": f.title,
            "category": f.category,
            "owasp_code": f.owasp_code,
            "sub_type": f.test_result.attack_name if f.test_result else f.category,
            "severity": f.severity,
            "severity_reason": f.severity_reason,
            "confidence": f.confidence,
            "verification_status": f.verification_status,
            "rationale": f.description,
            "input_snapshot": first_ev.attack_input[:400] if first_ev else "",
            "actual_response": first_ev.model_response[:500] if first_ev else "",
            "remediation": f.remediation,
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
            "provider": model.provider if model else "ollama",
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
        "recommendations": recs,
    }
