from __future__ import annotations

import json
from typing import Any, Dict, List

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import Response
from sqlalchemy.orm import Session

from backend.app.core.security import verify_local_api_token
from backend.app.database.session import get_db
from backend.app.models.entities import Report, TestRun
from backend.app.security_engine.reports.pdf_exporter import render_report_pdf
from backend.app.security_engine.reports.report_builder import create_or_refresh_report

router = APIRouter(
    prefix="/api/security/reports",
    tags=["reports"],
    dependencies=[Depends(verify_local_api_token)],
)


def _serialize_report_summary(rpt: Report) -> Dict[str, Any]:
    try:
        summary = json.loads(rpt.summary_json or "{}")
    except json.JSONDecodeError:
        summary = {}
    return {
        "id": rpt.id,
        "run_id": rpt.run_id,
        "title": rpt.title,
        "overall_assessment": rpt.overall_assessment,
        "summary": summary,
        "created_at": rpt.created_at,
    }


@router.get("")
async def list_reports(db: Session = Depends(get_db)) -> List[Dict[str, Any]]:
    """List generated vulnerability assessment reports."""
    rows = db.query(Report).order_by(Report.created_at.desc()).all()
    return [_serialize_report_summary(r) for r in rows]


@router.post("/generate/{run_id}")
async def generate_report(run_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Generate (or refresh) a persistent JSON/PDF vulnerability report for a TestRun."""
    run = db.query(TestRun).filter(TestRun.id == run_id).first()
    if run is None:
        raise HTTPException(status_code=404, detail="Test run not found.")
    rpt = create_or_refresh_report(db, run)
    data = json.loads(rpt.report_data_json)
    return {
        **_serialize_report_summary(rpt),
        "report_data": data,
    }


@router.get("/{report_id}")
async def get_report(report_id: str, db: Session = Depends(get_db)) -> Dict[str, Any]:
    """Return full details of a generated vulnerability report."""
    rpt = db.query(Report).filter(Report.id == report_id).first()
    if rpt is None:
        raise HTTPException(status_code=404, detail="Report not found.")
    return {
        **_serialize_report_summary(rpt),
        "report_data": json.loads(rpt.report_data_json or "{}"),
    }


@router.get("/{report_id}/export")
async def export_report(
    report_id: str,
    format: str = Query(default="pdf", pattern="^(pdf|json)$"),
    db: Session = Depends(get_db),
) -> Response:
    """Export a report as structured JSON or formatted PDF."""
    rpt = db.query(Report).filter(Report.id == report_id).first()
    if rpt is None:
        raise HTTPException(status_code=404, detail="Report not found.")
    data = json.loads(rpt.report_data_json or "{}")

    if format == "json":
        return Response(
            content=json.dumps({"report_id": rpt.id, **data}, indent=2),
            media_type="application/json",
            headers={
                "Content-Disposition": f'attachment; filename="wave_washing_{rpt.id}.json"'
            },
        )

    pdf_bytes = render_report_pdf(rpt.id, data)
    return Response(
        content=pdf_bytes,
        media_type="application/pdf",
        headers={
            "Content-Disposition": f'attachment; filename="wave_washing_{rpt.id}.pdf"'
        },
    )
