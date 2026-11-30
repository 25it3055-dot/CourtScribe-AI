# CourtScribe AI — MVP starter

A local-development starter for a courtroom transcription workflow. It includes:
- React + TypeScript + Vite + Tailwind frontend
- Browser microphone capture and live audio streaming over WebSocket
- FastAPI backend with SQLite/SQLAlchemy session storage
- Optional faster-whisper transcription (Hindi/English multilingual)
- Editable transcript, audio playback, session list, uncertain-word markers
- DOCX and PDF export endpoints

> **Important:** This is a prototype, not a certified court-recording system. Do not use it as an official record without legal, security, accuracy, consent, and court-administration review. The current streaming implementation buffers audio and transcribes completed chunks; it is not guaranteed word-by-word real-time. Original audio retention and authorized human verification are essential.

## Requirements
- Python 3.10+
- Node.js 20+
- A working microphone
- For local Whisper: install the backend requirements and allow the model to download once. CPU works but may be slow.

## Run backend
```bash
cd backend
python -m venv .venv
# macOS/Linux:
source .venv/bin/activate
# Windows:
# .venv\Scripts\activate
pip install -r requirements.txt
uvicorn app.main:app --reload --host 127.0.0.1 --port 8000
```
Open `http://127.0.0.1:8000/health`.

### Transcription mode
Set `COURTSCRIBE_DEMO_MODE=1` to run without downloading Whisper. In demo mode, audio is saved but transcription events will say that transcription is not configured.

For actual transcription, set `COURTSCRIBE_DEMO_MODE=0` (default) and install `faster-whisper`. The first run may download the model. Configure:
- `WHISPER_MODEL=small` (default; choose `medium` for better accuracy if hardware allows)
- `WHISPER_DEVICE=cpu` (or `cuda`)
- `WHISPER_COMPUTE_TYPE=int8` (or a GPU-compatible type)

## Run frontend
In another terminal:
```bash
cd frontend
npm install
npm run dev
```
Open the Vite URL, usually `http://localhost:5173`.

## Notes
- Browser microphone access requires localhost or HTTPS.
- The app stores session metadata, transcript text and audio files under `backend/data/`.
- The MVP uses a simple local setup and does not yet implement production authentication, role-based access control, encryption/key management, audit logs, backups, retention policy, or multi-tenant case isolation.
- Speaker labels are placeholders. pyannote.audio integration is not wired in this MVP because it requires model access/configuration and careful validation.
- Noise reduction, VAD, word alignment, Hindi/English auto language switching, and legal vocabulary boosting are extension points, not claimed as completed features.
- Never silently normalize or rewrite spoken words. Review and correct transcripts manually.
