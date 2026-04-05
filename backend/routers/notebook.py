import io
import json
from datetime import datetime
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from models.database import get_db, ResearchNote, BacktestRun
from models.schemas import NoteCreate

router = APIRouter(prefix="/notebook", tags=["notebook"])


# ── Notes CRUD ────────────────────────────────────────────────────────────────

@router.post("/note")
def create_note(note: NoteCreate, db: Session = Depends(get_db)):
    obj = ResearchNote(
        title=note.title,
        body=note.body,
        tags=note.tags,
        linked_analysis_id=note.linked_analysis_id,
        linked_analysis_type=note.linked_analysis_type,
    )
    db.add(obj)
    db.commit()
    db.refresh(obj)
    return _note_to_dict(obj)


@router.get("/notes")
def list_notes(
    tag: Optional[str] = Query(None),
    search: Optional[str] = Query(None),
    limit: int = 50,
    db: Session = Depends(get_db),
):
    q = db.query(ResearchNote).order_by(ResearchNote.timestamp.desc())
    notes = q.limit(limit).all()

    result = [_note_to_dict(n) for n in notes]

    if tag:
        result = [n for n in result if tag.lower() in n["tags"].lower()]
    if search:
        s = search.lower()
        result = [n for n in result if s in n["title"].lower() or s in n["body"].lower()]

    return result


@router.get("/note/{note_id}")
def get_note(note_id: int, db: Session = Depends(get_db)):
    note = db.query(ResearchNote).filter(ResearchNote.id == note_id).first()
    if not note:
        raise HTTPException(status_code=404, detail="Note not found")
    return _note_to_dict(note)


@router.put("/note/{note_id}")
def update_note(note_id: int, note: NoteCreate, db: Session = Depends(get_db)):
    obj = db.query(ResearchNote).filter(ResearchNote.id == note_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Note not found")
    obj.title = note.title
    obj.body = note.body
    obj.tags = note.tags
    obj.linked_analysis_id = note.linked_analysis_id
    obj.linked_analysis_type = note.linked_analysis_type
    db.commit()
    db.refresh(obj)
    return _note_to_dict(obj)


@router.delete("/note/{note_id}")
def delete_note(note_id: int, db: Session = Depends(get_db)):
    obj = db.query(ResearchNote).filter(ResearchNote.id == note_id).first()
    if not obj:
        raise HTTPException(status_code=404, detail="Note not found")
    db.delete(obj)
    db.commit()
    return {"deleted": note_id}


def _note_to_dict(n: ResearchNote) -> dict:
    return {
        "id": n.id,
        "title": n.title,
        "body": n.body,
        "tags": n.tags,
        "timestamp": str(n.timestamp),
        "linked_analysis_id": n.linked_analysis_id,
        "linked_analysis_type": n.linked_analysis_type,
    }


# ── PDF Report ────────────────────────────────────────────────────────────────

@router.get("/report/{backtest_id}")
def generate_report(backtest_id: int, db: Session = Depends(get_db)):
    run = db.query(BacktestRun).filter(BacktestRun.id == backtest_id).first()
    if not run:
        raise HTTPException(status_code=404, detail="Backtest run not found")

    notes = (
        db.query(ResearchNote)
        .filter(
            ResearchNote.linked_analysis_id == backtest_id,
            ResearchNote.linked_analysis_type == "backtest",
        )
        .all()
    )

    metrics = json.loads(run.results_json or "{}")
    params = json.loads(run.params_json or "{}")

    pdf_bytes = _build_pdf(run, metrics, params, notes)

    return StreamingResponse(
        io.BytesIO(pdf_bytes),
        media_type="application/pdf",
        headers={"Content-Disposition": f"attachment; filename=backtest_report_{backtest_id}.pdf"},
    )


def _build_pdf(run: BacktestRun, metrics: dict, params: dict, notes) -> bytes:
    from reportlab.lib.pagesizes import letter
    from reportlab.lib import colors
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import inch
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, HRFlowable
    from reportlab.lib.enums import TA_LEFT, TA_CENTER

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=letter, leftMargin=0.75*inch, rightMargin=0.75*inch,
                            topMargin=0.75*inch, bottomMargin=0.75*inch)
    styles = getSampleStyleSheet()

    DARK = colors.HexColor("#0a0e1a")
    TEAL = colors.HexColor("#00d4aa")
    AMBER = colors.HexColor("#f59e0b")
    LIGHT = colors.HexColor("#e2e8f0")
    MUTED = colors.HexColor("#64748b")

    title_style = ParagraphStyle("title", fontSize=20, textColor=TEAL,
                                 spaceAfter=4, fontName="Helvetica-Bold")
    h2_style = ParagraphStyle("h2", fontSize=13, textColor=AMBER,
                              spaceBefore=12, spaceAfter=4, fontName="Helvetica-Bold")
    body_style = ParagraphStyle("body", fontSize=10, textColor=colors.black, spaceAfter=4)
    mono_style = ParagraphStyle("mono", fontSize=9, textColor=MUTED, fontName="Courier")

    story = []

    # Title
    story.append(Paragraph(f"Backtest Report — {run.strategy_name.replace('_', ' ').title()}", title_style))
    story.append(Paragraph(f"Generated {datetime.now().strftime('%Y-%m-%d %H:%M')} | Run ID: {run.id}", mono_style))
    story.append(HRFlowable(width="100%", thickness=1, color=TEAL))
    story.append(Spacer(1, 0.15*inch))

    # Strategy Parameters
    story.append(Paragraph("Strategy Parameters", h2_style))
    param_data = [["Parameter", "Value"],
                  ["Tickers", run.tickers],
                  ["Period", f"{run.start_date} → {run.end_date}"],
                  ["Strategy", run.strategy_name]]
    for k, v in params.items():
        param_data.append([k.replace("_", " ").title(), str(v)])

    t = Table(param_data, colWidths=[2.5*inch, 4*inch])
    t.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), TEAL),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(t)
    story.append(Spacer(1, 0.15*inch))

    # Performance Metrics
    story.append(Paragraph("Performance Metrics", h2_style))
    metric_rows = [
        ["Metric", "Strategy", "Benchmark (SPY)"],
        ["CAGR", f"{metrics.get('cagr', 0)*100:.2f}%", f"{metrics.get('benchmark_cagr', 0)*100:.2f}%"],
        ["Sharpe Ratio", f"{metrics.get('sharpe_ratio', 0):.3f}", f"{metrics.get('benchmark_sharpe', 0):.3f}"],
        ["Sortino Ratio", f"{metrics.get('sortino_ratio', 0):.3f}", "—"],
        ["Max Drawdown", f"{metrics.get('max_drawdown', 0)*100:.2f}%", "—"],
        ["Max DD Date", metrics.get("max_drawdown_date", "—"), "—"],
        ["Win Rate", f"{metrics.get('win_rate', 0)*100:.1f}%", "—"],
        ["Avg Win", f"{metrics.get('avg_win', 0)*100:.2f}%", "—"],
        ["Avg Loss", f"{metrics.get('avg_loss', 0)*100:.2f}%", "—"],
        ["Total Trades", str(metrics.get("total_trades", 0)), "—"],
        ["Annual Volatility", f"{metrics.get('annual_volatility', 0)*100:.2f}%", "—"],
    ]

    mt = Table(metric_rows, colWidths=[2.5*inch, 2*inch, 2*inch])
    mt.setStyle(TableStyle([
        ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#1e293b")),
        ("TEXTCOLOR", (0, 0), (-1, 0), TEAL),
        ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"),
        ("FONTSIZE", (0, 0), (-1, -1), 9),
        ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, colors.HexColor("#f8fafc")]),
        ("GRID", (0, 0), (-1, -1), 0.5, colors.HexColor("#e2e8f0")),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
        ("TOPPADDING", (0, 0), (-1, -1), 5),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 5),
    ]))
    story.append(mt)

    # Research Notes
    if notes:
        story.append(Spacer(1, 0.15*inch))
        story.append(Paragraph("Research Notes", h2_style))
        for note in notes:
            story.append(Paragraph(f"<b>{note.title}</b> — {str(note.timestamp)[:10]}", body_style))
            story.append(Paragraph(note.body[:2000] if note.body else "", body_style))
            if note.tags:
                story.append(Paragraph(f"Tags: {note.tags}", mono_style))
            story.append(Spacer(1, 0.1*inch))

    doc.build(story)
    return buf.getvalue()
