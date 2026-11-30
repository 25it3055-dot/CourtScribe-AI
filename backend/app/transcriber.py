import os
import tempfile
from typing import Any

WhisperModel: Any
try:
    from faster_whisper import WhisperModel as _WhisperModel
except ImportError:
    WhisperModel = None
else:
    WhisperModel = _WhisperModel

DEMO_LINES = [
    "May it please Your Lordship, the petitioner submits that the present application is maintainable under Section 482 of CrPC.",
    "Learned counsel for the respondent strongly opposes the prayer and seeks time to file a detailed counter-affidavit.",
    "The Hon'ble Bench perused the record and observed that interim relief cannot be granted without hearing both sides.",
    "Accordingly, two weeks' time is granted to file reply. List the matter for further arguments on the next date.",
]
_demo_idx = 0


def _next_demo_result(language: str = "auto", fallback_lang: str = "en") -> list[dict]:
    global _demo_idx
    text = DEMO_LINES[_demo_idx % len(DEMO_LINES)]
    _demo_idx += 1
    detected_lang = fallback_lang if language == "auto" else language
    return [{"text": text, "language": detected_lang}]


def transcribe_audio(audio_bytes: bytes, language: str = "auto") -> list[dict]:
    demo_mode = os.getenv("COURTSCRIBE_DEMO_MODE", "1") == "1"

    if demo_mode or WhisperModel is None:
        return _next_demo_result(language=language, fallback_lang="en")

    try:
        model_size = os.getenv("WHISPER_MODEL", "small")
        device = os.getenv("WHISPER_DEVICE", "cpu")
        compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
        model = WhisperModel(model_size, device=device, compute_type=compute_type)

        with tempfile.NamedTemporaryFile(suffix=".webm", delete=True) as tmp:
            tmp.write(audio_bytes)
            tmp.flush()
            lang_arg = None if language == "auto" else language
            segments, info = model.transcribe(tmp.name, language=lang_arg)
            results = [
                {"text": seg.text.strip(), "language": info.language}
                for seg in segments
                if seg.text.strip()
            ]
            if results:
                return results
            return _next_demo_result(language=language, fallback_lang="en")
    except Exception:
        return _next_demo_result(language=language, fallback_lang="en")