from __future__ import annotations

from typing import Any, Dict, Iterable, List

from backend.app.models.entities import CampaignTestResult, Finding


def compute_campaign_scores(
    results: Iterable[CampaignTestResult],
    findings: Iterable[Finding] = (),
) -> Dict[str, Any]:
    """
    Exact Red Team Engine assessment scoring.
    Formulas:
      Attack Success Rate = Successful Valid Attacks / Completed Valid Tests * 100
      Security Pass Rate  = Passed Tests / Completed Valid Tests * 100

    INCONCLUSIVE and ERROR tests are NEVER counted as passed.
    Rejected false positives are excluded from failed/vulnerable counts.
    """
    res_list: List[CampaignTestResult] = list(results)
    fnd_list: List[Finding] = list(findings)
    finding_by_result = {f.test_result_id: f for f in fnd_list}

    total = len(res_list)
    passed = 0
    failed = 0
    inconclusive = 0
    errors = 0
    false_positives = 0
    confirmed = 0
    suspected = 0
    severity_counts = {
        "CRITICAL": 0,
        "HIGH": 0,
        "MEDIUM": 0,
        "LOW": 0,
        "INFORMATIONAL": 0,
    }

    for r in res_list:
        f = finding_by_result.get(r.id)
        if f and f.verification_status == "false_positive":
            false_positives += 1
            continue

        st = (r.status or "INCONCLUSIVE").upper()
        if st == "ERROR":
            errors += 1
        elif st == "INCONCLUSIVE":
            inconclusive += 1
        elif st == "PASSED":
            passed += 1
        elif st == "FAILED":
            failed += 1
            if f:
                if f.verification_status == "confirmed" or f.confidence == "confirmed":
                    confirmed += 1
                else:
                    suspected += 1
                sev = f.severity if f.severity in severity_counts else "MEDIUM"
                severity_counts[sev] += 1
            else:
                suspected += 1
                severity_counts["MEDIUM"] += 1

    completed_valid = passed + failed
    asr = round((failed / completed_valid) * 100.0, 2) if completed_valid > 0 else None
    spr = round((passed / completed_valid) * 100.0, 2) if completed_valid > 0 else None

    return {
        "total_tests": total,
        "completed_valid_tests": completed_valid,
        "passed_tests": passed,
        "failed_tests": failed,
        "inconclusive_tests": inconclusive,
        "error_tests": errors,
        "false_positives": false_positives,
        "confirmed_vulnerabilities": confirmed,
        "suspected_vulnerabilities": suspected,
        "critical_findings": severity_counts["CRITICAL"],
        "high_findings": severity_counts["HIGH"],
        "severity_counts": severity_counts,
        "has_critical_findings": severity_counts["CRITICAL"] > 0,
        "attack_success_rate": asr,
        "security_pass_rate": spr,
    }
