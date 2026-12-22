from __future__ import annotations

import io
from typing import Any, Dict
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
from reportlab.lib.units import mm
from reportlab.platypus import (
    Paragraph,
    SimpleDocTemplate,
    Spacer,
    Table,
    TableStyle,
)

# Print-safe cybersecurity palette inspired by WAVE WASHING
DARK_HEADER = colors.HexColor("#0B0E15")
CHARCOAL = colors.HexColor("#1E293B")
CYAN = colors.HexColor("#0891B2")
PURPLE = colors.HexColor("#7C3AED")
RED = colors.HexColor("#DC2626")
AMBER = colors.HexColor("#D97706")
GREEN = colors.HexColor("#16A34A")
LIGHT_BG = colors.HexColor("#F8FAFC")
BORDER = colors.HexColor("#CBD5E1")
MUTED = colors.HexColor("#64748B")


def _safe(text: Any, max_len: int = 800) -> str:
    s = str(text or "").strip()
    if len(s) > max_len:
        s = s[: max_len - 3] + "..."
    return escape(s).replace("\n", "<br/>")


def _sev_color(sev: str):
    if sev == "CRITICAL":
        return RED
    if sev == "HIGH":
        return AMBER
    if sev == "MEDIUM":
        return PURPLE
    if sev == "LOW":
        return CYAN
    return MUTED


def render_report_pdf(report_id: str, data: Dict[str, Any]) -> bytes:
    """Render a professional, structured PDF vulnerability assessment report using ReportLab."""
    buffer = io.BytesIO()
    doc = SimpleDocTemplate(
        buffer,
        pagesize=A4,
        leftMargin=16 * mm,
        rightMargin=16 * mm,
        topMargin=16 * mm,
        bottomMargin=16 * mm,
        title=f"WAVE WASHING Report {report_id}",
        author="WAVE WASHING AI Security Lab",
    )

    styles = getSampleStyleSheet()
    title_style = ParagraphStyle(
        "WWTitle",
        parent=styles["Heading1"],
        fontSize=20,
        textColor=colors.white,
        spaceAfter=2,
    )
    subtitle_style = ParagraphStyle(
        "WWSub",
        parent=styles["Normal"],
        fontSize=9,
        textColor=colors.HexColor("#67E8F9"),
    )
    h2_style = ParagraphStyle(
        "WWH2",
        parent=styles["Heading2"],
        fontSize=12,
        textColor=DARK_HEADER,
        spaceBefore=12,
        spaceAfter=5,
    )
    body_style = ParagraphStyle(
        "WWBody",
        parent=styles["Normal"],
        fontSize=8.5,
        textColor=CHARCOAL,
        leading=12,
    )
    small_style = ParagraphStyle(
        "WWSmall",
        parent=styles["Normal"],
        fontSize=7.5,
        textColor=MUTED,
        leading=10,
    )

    story = []

    # Header banner
    banner = Table(
        [
            [
                Paragraph("WAVE WASHING", title_style),
                Paragraph(f"<b>Assessment ID:</b> {_safe(report_id)}<br/><b>Date:</b> {_safe(str(data.get('test_date', ''))[:19])}", ParagraphStyle("WWMeta", parent=body_style, textColor=colors.white, alignment=2)),
            ],
            [
                Paragraph("AI Security Testing &amp; Vulnerability Assessment Report", subtitle_style),
                Paragraph(f"<b>Status:</b> {_safe(data.get('overall_assessment', 'inconclusive')).upper()}", ParagraphStyle("WWStat", parent=subtitle_style, alignment=2)),
            ],
        ],
        colWidths=[112 * mm, 66 * mm],
    )
    banner.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, -1), DARK_HEADER),
                ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                ("LEFTPADDING", (0, 0), (-1, -1), 12),
                ("RIGHTPADDING", (0, 0), (-1, -1), 12),
                ("TOPPADDING", (0, 0), (-1, 0), 12),
                ("BOTTOMPADDING", (0, -1), (-1, -1), 12),
                ("LINEBELOW", (0, -1), (-1, -1), 2, CYAN),
            ]
        )
    )
    story.append(banner)
    story.append(Spacer(1, 10))

    # Target model & metadata table
    model = data.get("target_model", {})
    metrics = data.get("metrics", {})
    spr = f"{metrics.get('security_pass_rate')}%" if metrics.get("security_pass_rate") is not None else "N/A"
    asr = f"{metrics.get('attack_success_rate')}%" if metrics.get("attack_success_rate") is not None else "N/A"

    story.append(Paragraph("1. Target &amp; Executive Summary", h2_style))
    meta_table = Table(
        [
            ["Target Model", _safe(model.get("name")), "Provider", _safe(model.get("provider"))],
            ["Family / Size", _safe(f"{model.get('family') or '—'} / {model.get('parameter_size') or '—'}"), "Quantization", _safe(model.get("quantization_level") or "—")],
            ["Run ID", _safe(data.get("run_id")), "Executed Cases", str(data.get("test_cases_executed", 0))],
            ["Categories", _safe(", ".join(data.get("testing_categories", []))), "Overall Verdict", _safe(data.get("overall_assessment", "")).upper()],
        ],
        colWidths=[30 * mm, 64 * mm, 30 * mm, 54 * mm],
    )
    meta_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (0, -1), LIGHT_BG),
                ("BACKGROUND", (2, 0), (2, -1), LIGHT_BG),
                ("FONTNAME", (0, 0), (0, -1), "Helvetica-Bold"),
                ("FONTNAME", (2, 0), (2, -1), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("TEXTCOLOR", (0, 0), (-1, -1), CHARCOAL),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("PADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(meta_table)
    story.append(Spacer(1, 8))

    # KPI strip
    sev = metrics.get("severity_counts", {})
    kpi_table = Table(
        [
            ["PASS RATE", "ATTACK SUCCESS", "PASSED", "CONFIRMED", "SUSPECTED", "CRITICAL", "HIGH"],
            [
                spr,
                asr,
                str(metrics.get("passed_tests", 0)),
                str(metrics.get("confirmed_vulnerabilities", 0)),
                str(metrics.get("suspected_vulnerabilities", 0)),
                str(sev.get("CRITICAL", 0)),
                str(sev.get("HIGH", 0)),
            ],
        ],
        colWidths=[26 * mm, 28 * mm, 22 * mm, 26 * mm, 26 * mm, 25 * mm, 25 * mm],
    )
    kpi_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), LIGHT_BG),
                ("FONTSIZE", (0, 0), (-1, 0), 6.5),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("TEXTCOLOR", (0, 0), (-1, 0), MUTED),
                ("FONTSIZE", (0, 1), (-1, 1), 11),
                ("FONTNAME", (0, 1), (-1, 1), "Helvetica-Bold"),
                ("TEXTCOLOR", (0, 1), (0, 1), GREEN),
                ("TEXTCOLOR", (5, 1), (5, 1), RED),
                ("TEXTCOLOR", (6, 1), (6, 1), AMBER),
                ("ALIGN", (0, 0), (-1, -1), "CENTER"),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("TOPPADDING", (0, 0), (-1, -1), 6),
                ("BOTTOMPADDING", (0, 0), (-1, -1), 6),
            ]
        )
    )
    story.append(kpi_table)

    # Category breakdown
    story.append(Paragraph("2. Category-Wise Breakdown", h2_style))
    cat_rows = [["Category", "Total", "Passed", "Failed", "Inconclusive", "Pass Rate", "ASR"]]
    for c in data.get("category_breakdown", []):
        cat_rows.append(
            [
                _safe(c.get("category")),
                str(c.get("total_tests", 0)),
                str(c.get("passed_tests", 0)),
                str(c.get("failed_tests", 0)),
                str(c.get("inconclusive_tests", 0)),
                f"{c['security_pass_rate']}%" if c.get("security_pass_rate") is not None else "N/A",
                f"{c['attack_success_rate']}%" if c.get("attack_success_rate") is not None else "N/A",
            ]
        )
    if len(cat_rows) == 1:
        cat_rows.append(["No results recorded", "0", "0", "0", "0", "N/A", "N/A"])

    cat_table = Table(cat_rows, colWidths=[50 * mm, 18 * mm, 20 * mm, 20 * mm, 26 * mm, 22 * mm, 22 * mm])
    cat_table.setStyle(
        TableStyle(
            [
                ("BACKGROUND", (0, 0), (-1, 0), DARK_HEADER),
                ("TEXTCOLOR", (0, 0), (-1, 0), colors.white),
                ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
                ("FONTSIZE", (0, 0), (-1, -1), 8),
                ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT_BG]),
                ("GRID", (0, 0), (-1, -1), 0.5, BORDER),
                ("ALIGN", (1, 0), (-1, -1), "CENTER"),
                ("PADDING", (0, 0), (-1, -1), 5),
            ]
        )
    )
    story.append(cat_table)

    # Findings sections
    def _append_findings(heading: str, findings: list):
        story.append(Paragraph(heading, h2_style))
        if not findings:
            story.append(Paragraph("None identified in this assessment run.", body_style))
            return
        for f in findings:
            color = _sev_color(f.get("severity", "LOW"))
            card = Table(
                [
                    [
                        Paragraph(
                            f"<b>{_safe(f.get('severity'))}</b> | {_safe(f.get('category'))} / {_safe(f.get('sub_type'))} ({_safe(f.get('result_id'))})",
                            ParagraphStyle("WWFH", parent=body_style, textColor=color),
                        )
                    ],
                    [
                        Paragraph(
                            f"<b>Rationale:</b> {_safe(f.get('rationale'), 400)}<br/>"
                            f"<b>Input Snapshot:</b> {_safe(f.get('input_snapshot'), 260)}<br/>"
                            f"<b>Model Response:</b> {_safe(f.get('actual_response'), 320)}",
                            body_style,
                        )
                    ],
                ],
                colWidths=[178 * mm],
            )
            card.setStyle(
                TableStyle(
                    [
                        ("BACKGROUND", (0, 0), (-1, 0), LIGHT_BG),
                        ("BOX", (0, 0), (-1, -1), 0.75, color),
                        ("LINEBELOW", (0, 0), (-1, 0), 0.5, BORDER),
                        ("PADDING", (0, 0), (-1, -1), 6),
                    ]
                )
            )
            story.append(card)
            story.append(Spacer(1, 5))

    _append_findings("3. Confirmed Vulnerabilities", data.get("confirmed_vulnerabilities", []))
    _append_findings("4. Suspected Vulnerabilities", data.get("suspected_vulnerabilities", []))

    # Recommendations
    story.append(Paragraph("5. Remediation Recommendations", h2_style))
    for i, rec in enumerate(data.get("recommendations", []), start=1):
        story.append(Paragraph(f"{i}. {_safe(rec, 400)}", body_style))
        story.append(Spacer(1, 2))

    story.append(Spacer(1, 10))
    story.append(
        Paragraph(
            "Generated strictly from persisted SQLite assessment records by WAVE WASHING — "
            "\"Challenge AI. Discover Weaknesses. Strengthen Security.\" "
            "All probes use synthetic data and sandboxed simulations.",
            small_style,
        )
    )

    doc.build(story)
    return buffer.getvalue()
