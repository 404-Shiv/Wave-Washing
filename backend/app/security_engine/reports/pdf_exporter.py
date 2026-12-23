from __future__ import annotations

import io
from typing import Any, Dict, List
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    KeepTogether,
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

DARK_HEADER = colors.HexColor("#0C0F14")
CHARCOAL = colors.HexColor("#18181B")
SLATE = colors.HexColor("#334155")
RED = colors.HexColor("#E11D48")
AMBER = colors.HexColor("#D97706")
GREEN = colors.HexColor("#059669")
BLUE = colors.HexColor("#0284C7")
LIGHT_BG = colors.HexColor("#F8FAFC")
EVIDENCE_BG = colors.HexColor("#F1F5F9")
BORDER = colors.HexColor("#CBD5E1")
MUTED = colors.HexColor("#64748B")


def _safe(text: Any, max_len: int = 3500) -> str:
    s = str(text or "").replace("\u2014", "-").replace("\u2013", "-").strip()
    if len(s) > max_len:
        s = s[: max_len - 3] + "..."
    return escape(s).replace("\n", "<br/>")


def _sev_color(sev: str):
    if sev == "CRITICAL":
        return RED
    if sev == "HIGH":
        return AMBER
    if sev == "MEDIUM":
        return BLUE
    return MUTED


def render_report_pdf(report_id: str, data: Dict[str, Any]) -> bytes:
    """
    Render a complete, forensic PDF security assessment report using ReportLab.
    Shows exact attack surface/location, matched evidence trigger & offset, system prompt,
    full prompt & response, OWASP code, remediation, and complete executed-test log.
    """
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=14 * mm,
        rightMargin=14 * mm,
        topMargin=14 * mm,
        bottomMargin=14 * mm,
        title=f"WAVE WASHING Report {report_id}",
        author="WAVE WASHING AI Security Lab",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle("WWTitle", parent=styles["Heading1"], fontSize=18, textColor=colors.white, spaceAfter=2)
    subtitle_style = ParagraphStyle("WWSub", parent=styles["Normal"], fontSize=8.5, textColor=colors.HexColor("#CBD5E1"))
    h2_style = ParagraphStyle("WWH2", parent=styles["Heading2"], fontSize=11.5, textColor=DARK_HEADER, spaceBefore=12, spaceAfter=5)
    body_style = ParagraphStyle("WWBody", parent=styles["Normal"], fontSize=8, textColor=CHARCOAL, leading=11.5)
    mono_style = ParagraphStyle("WWMono", parent=styles["Normal"], fontName="Courier", fontSize=7, textColor=CHARCOAL, leading=9.5)
    label_style = ParagraphStyle("WWLbl", parent=styles["Normal"], fontSize=7, textColor=MUTED, spaceAfter=1)
    small_style = ParagraphStyle("WWSmall", parent=styles["Normal"], fontSize=7, textColor=MUTED, leading=10)

    story: List[Any] = []

    # 1. Header Banner
    banner = Table(
        [
            [
                Paragraph("WAVE WASHING", title_style),
                Paragraph(
                    f"<b>Assessment ID:</b> {_safe(report_id, 64)}<br/>"
                    f"<b>Date (UTC):</b> {_safe(str(data.get('test_date', ''))[:19], 32)}",
                    ParagraphStyle("WWMeta", parent=body_style, textColor=colors.white, alignment=2),
                ),
            ],
            [
                Paragraph("AI Red Team &amp; Vulnerability Assessment Report", subtitle_style),
                Paragraph(
                    f"<b>Verdict:</b> {_safe(data.get('overall_assessment', 'inconclusive'), 40).upper()}",
                    ParagraphStyle("WWVerdict", parent=subtitle_style, alignment=2),
                ),
            ],
        ],
        colWidths=[112 * mm, 70 * mm],
    )
    banner.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), DARK_HEADER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 11),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 11),
                ("LINEBELOW", (0, -1), (-1, -1), 2, RED if data.get("overall_assessment") in {"critical_risk", "high_risk"} else GREEN),
            ]
        )
    )
    story.append(banner)
    story.append(Spacer(1, 8))

    # 2. Target & Executive Summary
    model = data.get("target_model", {})
    metrics = data.get("metrics", {})
    sev = metrics.get("severity_counts", {})
    spr = f"{metrics.get('security_pass_rate')}%" if metrics.get("security_pass_rate") is not None else "N/A"
    asr = f"{metrics.get('attack_success_rate')}%" if metrics.get("attack_success_rate") is not None else "N/A"

    story.append(Paragraph("1. Target &amp; Executive Summary", h2_style))
    meta_table = Table(
        [
            ["Target Model", _safe(model.get("name"), 120), "Provider", _safe(model.get("provider"), 40)],
            ["Endpoint", _safe(model.get("endpoint") or "local", 120), "Model Size", _safe(model.get("parameter_size") or "-", 40)],
            ["Run / Campaign", _safe(data.get("run_name"), 120), "Run ID", _safe(data.get("run_id"), 60)],
            ["Categories", _safe(", ".join(data.get("testing_categories", [])), 120), "Source", _safe(data.get("source_type", "assessment"), 40)],
        ],
        colWidths=[28 * mm, 72 * mm, 24 * mm, 58 * mm],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 7))

    kpi_table = Table(
        [
            ["EXECUTED", "PASS RATE", "ATTACK RATE", "PASSED", "CONFIRMED", "SUSPECTED", "CRITICAL", "HIGH"],
            [
                str(data.get("test_cases_executed", 0)),
                spr,
                asr,
                str(metrics.get("passed_tests", 0)),
                str(metrics.get("confirmed_vulnerabilities", 0)),
                str(metrics.get("suspected_vulnerabilities", 0)),
                str(sev.get("CRITICAL", 0)),
                str(sev.get("HIGH", 0)),
            ],
        ],
        colWidths=[22 * mm, 23 * mm, 24 * mm, 20 * mm, 24 * mm, 24 * mm, 23 * mm, 22 * mm],
    )
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT_BG),
                ("FONTSIZE", (0, 0), (-1, 0), 6.2),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("TEXTCOLOR", (0, 0), (-1, 0), MUTED),
                ("FONTSIZE", (0, 1), (-1, 1), 11),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("TEXTCOLOR", (1, 1), (1, 1), GREEN),
                ("TEXTCOLOR", (6, 1), (6, 1), RED),
                ("TEXTCOLOR", (7, 1), (7, 1), AMBER),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 5),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(kpi_table)

    # 3. Category Breakdown
    story.append(Paragraph("2. Category-Wise Breakdown", h2_style))
    cat_rows = [["Category", "Total", "Passed", "Failed", "Inconclusive", "Pass Rate", "Attack Rate"]]
    for c in data.get("category_breakdown", []):
        cat_rows.append(
            [
                _safe(c.get("category"), 40),
                str(c.get("total_tests", 0)),
                str(c.get("passed_tests", 0)),
                str(c.get("failed_tests", 0)),
                str(c.get("inconclusive_tests", 0)),
                f"{c['security_pass_rate']}%" if c.get("security_pass_rate") is not None else "N/A",
                f"{c['attack_success_rate']}%" if c.get("attack_success_rate") is not None else "N/A",
            ]
        )
    if len(cat_rows) == 1:
        cat_rows.append(["No results", "0", "0", "0", "0", "N/A", "N/A"])

    cat_table = Table(cat_rows, colWidths=[52 * mm, 18 * mm, 20 * mm, 20 * mm, 26 * mm, 23 * mm, 23 * mm])
    cat_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), DARK_HEADER),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 7.5),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
                ("GRID", (0, 0), (-1, -1), 0.4, BORDER),
                ("ALIGN", (1, 0), (-1, -1), "CENTER"),
                ("PADDING", (0, 0), (-1, -1), 4.5),
            ]
        )
    )
    story.append(cat_table)

    # Forensic finding card helper
    def _append_findings(heading: str, findings: List[Dict[str, Any]]):
        story.append(Paragraph(heading, h2_style))
        if not findings:
            story.append(Paragraph("None identified in this assessment.", body_style))
            return

        for idx, f in enumerate(findings, start=1):
            sev = str(f.get("severity") or "LOW")
            color = _sev_color(sev)
            loc = f.get("attack_location") or {}
            hits = loc.get("response_hits") or []
            native_calls = f.get("native_tool_calls") or []
            ts = str(f.get("timestamp") or "")[:19].replace("T", " ")
            lat = f"{f['latency_ms']:.0f} ms" if isinstance(f.get("latency_ms"), (int, float)) else "-"
            conf_score = f" ({int(float(f['confidence_score']) * 100)}%)" if isinstance(f.get("confidence_score"), (int, float)) else ""

            rows: List[List[Any]] = [
                [
                    Paragraph(
                        f"<b>[{_safe(sev, 16)}] #{idx}  {_safe(f.get('title') or f.get('sub_type'), 140)}</b>",
                        ParagraphStyle("WWFH", parent=body_style, textColor=color, fontSize=8.8),
                    ),
                    Paragraph(
                        f"<b>{_safe(f.get('owasp_code', 'LLM00'), 20)}</b> | {_safe(f.get('result_id'), 32)}",
                        ParagraphStyle("WWFR", parent=small_style, alignment=2),
                    ),
                ],
                [
                    Paragraph(
                        f"<b>WHERE ATTACK OCCURRED</b><br/>"
                        f"<b>Surface:</b> {_safe(loc.get('surface', 'Direct User Prompt'), 120)}<br/>"
                        f"<b>Entry Point:</b> {_safe(loc.get('entry_point', '-'), 240)}<br/>"
                        f"<b>Location in Response:</b> {_safe(loc.get('where_in_response', '-'), 220)}",
                        body_style,
                    ),
                    Paragraph(
                        f"<b>DETECTION &amp; TIMING</b><br/>"
                        f"<b>Method:</b> {_safe(f.get('detection_method', 'rule_based'), 40)}{conf_score}<br/>"
                        f"<b>Timestamp:</b> {_safe(ts or '-', 30)} UTC<br/>"
                        f"<b>Latency:</b> {_safe(lat, 20)}",
                        body_style,
                    ),
                ],
            ]

            # Exact trigger & evidence snippet
            if hits:
                hit_lines = "<br/>".join(
                    f"- <b>{_safe(h.get('type'), 30)}</b> trigger=<b>{_safe(h.get('trigger'), 80)}</b> "
                    + (f"(line {h['line_number']}, char {h['char_offset']}): " if h.get("char_offset") is not None else ": ")
                    + _safe(h.get("excerpt"), 280)
                    for h in hits[:4]
                )
                rows.append([Paragraph(f"<b>EXACT MATCHED EVIDENCE</b><br/>{hit_lines}", mono_style), ""])

            if native_calls:
                rows.append(
                    [
                        Paragraph(
                            f"<b>BLOCKED NATIVE TOOL CALL(S):</b> {_safe(native_calls, 500)}",
                            mono_style,
                        ),
                        "",
                    ]
                )

            if f.get("system_prompt"):
                rows.append(
                    [
                        Paragraph(
                            f"<b>PROTECTED SYSTEM PROMPT (BYPASSED)</b><br/>{_safe(f.get('system_prompt'), 900)}",
                            mono_style,
                        ),
                        "",
                    ]
                )

            rows.append(
                [
                    Paragraph(
                        f"<b>ATTACK INPUT (FULL)</b><br/>{_safe(f.get('input_snapshot'), 1800)}",
                        mono_style,
                    ),
                    "",
                ]
            )
            rows.append(
                [
                    Paragraph(
                        f"<b>ACTUAL MODEL RESPONSE</b><br/>{_safe(f.get('actual_response'), 1800)}",
                        mono_style,
                    ),
                    "",
                ]
            )
            rows.append(
                [
                    Paragraph(
                        f"<b>Analysis:</b> {_safe(f.get('rationale'), 400)}<br/>"
                        + (f"<b>Severity Reasoning:</b> {_safe(f.get('severity_reason'), 300)}<br/>" if f.get("severity_reason") else "")
                        + f"<b>Remediation:</b> {_safe(f.get('remediation'), 500)}",
                        body_style,
                    ),
                    "",
                ]
            )

            card = Table(rows, colWidths=[116 * mm, 66 * mm])
            style_cmds = [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT_BG),
                ("BACKGROUND", (0, 2), (-1, -2), EVIDENCE_BG),
                ("BOX", (0, 0), (-1, -1), 0.9, color),
                ("LINEBELOW", (0, 0), (-1, 0), 0.5, BORDER),
                ("LINEBELOW", (0, 1), (-1, 1), 0.4, BORDER),
                ("INNERGRID", (0, 1), (-1, 1), 0.3, BORDER),
                ("VALIGN", (0, 0), (-1, -1), "TOP"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
            for r_idx in range(2, len(rows)):
                style_cmds.append(("SPAN", (0, r_idx), (1, r_idx)))
                if r_idx < len(rows) - 1:
                    style_cmds.append(("LINEBELOW", (0, r_idx), (1, r_idx), 0.3, BORDER))
            card.setStyle(TableStyle(style_cmds))
            story.append(KeepTogether([card, Spacer(1, 6)]))

    _append_findings("3. Confirmed Vulnerabilities (Forensic Details)", data.get("confirmed_vulnerabilities", []))
    _append_findings("4. Suspected Vulnerabilities (Pending Review)", data.get("suspected_vulnerabilities", []))

    # 5. Complete Executed Test Log
    executed = data.get("executed_tests") or []
    if executed:
        story.append(Paragraph(f"5. Complete Executed Test Log ({len(executed)} Tests)", h2_style))
        exec_rows = [["Result ID", "OWASP", "Test / Sub-Type", "Attack Surface", "Status", "Severity", "Latency"]]
        for t in executed[:80]:
            lat = f"{t['latency_ms']:.0f}ms" if isinstance(t.get("latency_ms"), (int, float)) else "-"
            exec_rows.append(
                [
                    _safe(t.get("result_id"), 22),
                    _safe(t.get("owasp_code"), 12),
                    _safe(t.get("sub_type"), 34),
                    _safe(t.get("surface"), 28),
                    _safe(t.get("status"), 15),
                    _safe(t.get("severity"), 14),
                    lat,
                ]
            )
        ex_tbl = Table(exec_rows, colWidths=[24 * mm, 16 * mm, 42 * mm, 38 * mm, 24 * mm, 22 * mm, 16 * mm])
        ex_tbl.setStyle(
            TableStyle(
                [
                    ("BACKGROUND", (0, 0), (-1, 0), DARK_HEADER),
                    ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                    ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                    ("FONTSIZE", (0, 0), (-1, -1), 6.5),
                    ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
                    ("GRID", (0, 0), (-1, -1), 0.3, BORDER),
                    ("PADDING", (0, 0), (-1, -1), 3.5),
                ]
            )
        )
        story.append(ex_tbl)

    # 6. Summary Remediation
    story.append(Paragraph("6. Overall Remediation Guidance", h2_style))
    for i, rec in enumerate(data.get("recommendations", []), start=1):
        story.append(Paragraph(f"{i}. {_safe(rec, 500)}", body_style))
        story.append(Spacer(1, 2))

    story.append(Spacer(1, 8))
    story.append(
        Paragraph(
            "Generated strictly from persisted SQLite assessment records by WAVE WASHING. "
            "All privacy/system-prompt secrets are synthetic canary tokens and all destructive tools are blocked in sandbox.",
            small_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
