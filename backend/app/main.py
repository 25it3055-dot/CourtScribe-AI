import io, json, os, uuid
from pathlib import Path
from docx import Document
from fastapi import Depends, FastAPI, HTTPException, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, StreamingResponse
from fpdf import FPDF
from sqlalchemy.orm import Session
from .analyzer import analyze_court_transcript
from .database import Base, DATA_DIR, SessionLocal, engine
from .models import CourtSession
from .schemas import SessionCreate, TranscriptUpdate
from .transcriber import transcribe_audio

Base.metadata.create_all(bind=engine)
AUDIO_DIR = DATA_DIR / "audio"
AUDIO_DIR.mkdir(exist_ok=True)
app = FastAPI(title="CourtScribe AI API", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


def db_session():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


@app.get("/health")
def health():
    return {"status": "ok", "service": "CourtScribe AI"}


@app.post("/api/sessions")
def create_session(payload: SessionCreate, db: Session = Depends(db_session)):
    item = CourtSession(case_number=payload.case_number, language=payload.language)
    db.add(item)
    db.commit()
    db.refresh(item)
    return serialize(item)


@app.get("/api/sessions")
def list_sessions(db: Session = Depends(db_session)):
    return [
        serialize(x)
        for x in db.query(CourtSession).order_by(CourtSession.id.desc()).all()
    ]


@app.get("/api/sessions/{session_id}")
def get_session(session_id: int, db: Session = Depends(db_session)):
    item = db.get(CourtSession, session_id)
    if not item:
        raise HTTPException(404, "Session not found")
    return serialize(item)


@app.put("/api/sessions/{session_id}/transcript")
def update_transcript(
    session_id: int, payload: TranscriptUpdate, db: Session = Depends(db_session)
):
    item = db.get(CourtSession, session_id)
    if not item:
        raise HTTPException(404, "Session not found")
    item.transcript = payload.transcript
    db.commit()
    db.refresh(item)
    return serialize(item)


@app.post("/api/sessions/{session_id}/analyze")
def analyze_session(session_id: int, db: Session = Depends(db_session)):
    item = db.get(CourtSession, session_id)
    if not item:
        raise HTTPException(404, "Session not found")
    if not item.transcript or not item.transcript.strip():
        raise HTTPException(
            400, "Transcript is empty. Record or enter text and save first."
        )
    analysis = analyze_court_transcript(item.transcript)
    return {"session_id": session_id, "analysis": analysis}


@app.get("/api/sessions/{session_id}/audio")
def get_audio(session_id: int, db: Session = Depends(db_session)):
    item = db.get(CourtSession, session_id)
    if not item or not item.audio_path or not Path(item.audio_path).exists():
        raise HTTPException(404, "Audio recording not found")
    return FileResponse(item.audio_path, media_type="audio/webm")


@app.websocket("/ws/sessions/{session_id}")
async def stream_audio(ws: WebSocket, session_id: int):
    await ws.accept()
    db = SessionLocal()
    item = db.get(CourtSession, session_id)
    if not item:
        await ws.send_json({"type": "error", "message": "Session not found"})
        await ws.close()
        db.close()
        return
    audio_file = AUDIO_DIR / f"session-{session_id}.webm"
    item.audio_path = str(audio_file)
    db.commit()
    try:
        while True:
            message = await ws.receive()
            if message.get("bytes"):
                chunk = message["bytes"]
                with audio_file.open("ab") as f:
                    f.write(chunk)
                try:
                    segments = transcribe_audio(chunk, item.language)
                    for seg in segments:
                        await ws.send_json({"type": "transcript", **seg})
                except Exception as exc:
                    await ws.send_json(
                        {"type": "warning", "message": f"Transcription issue: {exc}"}
                    )
            elif message.get("text"):
                data = json.loads(message["text"])
                if data.get("action") == "stop":
                    await ws.send_json(
                        {"type": "status", "message": "Recording stream stopped"}
                    )
                    break
                if data.get("action") == "ping":
                    await ws.send_json({"type": "pong"})
    except WebSocketDisconnect:
        pass
    finally:
        db.close()


@app.get("/api/sessions/{session_id}/export/{kind}")
def export_session(session_id: int, kind: str, db: Session = Depends(db_session)):
    item = db.get(CourtSession, session_id)
    if not item:
        raise HTTPException(404, "Session not found")
    analysis = (
        analyze_court_transcript(item.transcript)
        if (item.transcript and item.transcript.strip())
        else None
    )
    if kind == "docx":
        doc = Document()
        doc.add_heading("CourtScribe AI — Authorized Transcript & Order Sheet", 0)
        doc.add_paragraph(f"Case number: {item.case_number}")
        doc.add_paragraph(f"Language: {item.language}")
        doc.add_paragraph(f"Session ID: {item.id}")
        doc.add_heading("Hearing Transcript", level=1)
        doc.add_paragraph(item.transcript or "[No transcript text]")
        if analysis:
            doc.add_heading("AI Legal Brief & Draft Order", level=1)
            doc.add_paragraph(f"Summary: {analysis['case_summary']}")
            doc.add_paragraph(
                f"Cited Sections: {', '.join(analysis['cited_sections'])}"
            )
            doc.add_paragraph(analysis["draft_order"])
        stream = io.BytesIO()
        doc.save(stream)
        stream.seek(0)
        return StreamingResponse(
            stream,
            media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
            headers={"Content-Disposition": f'attachment; filename="case-{item.id}.docx"'},
        )
    if kind == "pdf":
        pdf = FPDF()
        pdf.add_page()
        pdf.set_font("Helvetica", "B", 16)
        pdf.cell(
            0, 10, "CourtScribe AI - Transcript & Order Sheet", new_x="LMARGIN", new_y="NEXT"
        )
        pdf.ln(5)
        pdf.set_font("Helvetica", "", 10)
        lines = [
            f"Case number: {item.case_number}",
            f"Language: {item.language}",
            f"Session ID: {item.id}",
            "",
            *(item.transcript or "[No transcript text]").splitlines(),
        ]
        if analysis:
            lines += [
                "",
                "--- AI LEGAL BRIEF & DRAFT ORDER ---",
                f"Summary: {analysis['case_summary']}",
                f"Cited Sections: {', '.join(analysis['cited_sections'])}",
                "",
                *analysis["draft_order"].splitlines(),
            ]
        for line in lines:
            safe_line = line.encode("latin-1", "replace").decode("latin-1")
            pdf.multi_cell(0, 6, safe_line)
        stream = io.BytesIO(pdf.output())
        return StreamingResponse(
            stream,
            media_type="application/pdf",
            headers={"Content-Disposition": f'attachment; filename="case-{item.id}.pdf"'},
        )
    raise HTTPException(400, "Export kind must be pdf or docx")


def serialize(x):
    return {
        "id": x.id,
        "case_number": x.case_number,
        "language": x.language,
        "transcript": x.transcript,
        "has_audio": bool(x.audio_path and Path(x.audio_path).exists()),
        "created_at": x.created_at.isoformat() if x.created_at else None,
    }