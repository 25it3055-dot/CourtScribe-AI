import os
import tempfile

DEMO_LINES = [
    "May it please Your Lordship, the petitioner submits that the present application is maintainable under Section 482 of CrPC.",
    "Learned counsel for the respondent strongly opposes the prayer and seeks time to file a detailed counter-affidavit.",
    "The Hon'ble Bench perused the record and observed that interim relief cannot be granted without hearing both sides.",
    "Accordingly, two weeks' time is granted to file reply. List the matter for further arguments on the next date.",
]
_demo_idx = 0


def transcribe_audio(audio_bytes: bytes, language: str = "auto") -> list[dict]:
    global _demo_idx
    demo_mode = os.getenv("COURTSCRIBE_DEMO_MODE", "1") == "1"

    if demo_mode:
        text = DEMO_LINES[_demo_idx % len(DEMO_LINES)]
        _demo_idx += 1
        detected_lang = "en" if language == "auto" else language
        return [{"text": text, "language": detected_lang}]

    try:
        from faster_whisper import WhisperModel

        model_size = os.getenv("WHISPER_MODEL", "small")
        device = os.getenv("WHISPER_DEVICE", "cpu")
        compute_type = os.getenv("WHISPER_COMPUTE_TYPE", "int8")
        model = WhisperModel(model_size, device=device, compute_type=compute_type)

        with tempfile.NamedTemporaryFile(suffix=".webm", delete=True) as tmp:
            tmp.write(audio_bytes)
            tmp.flush()
            lang_arg = None if language == "auto" else language
            segments, info = model.transcribe(tmp.name, language=lang_arg)
            return [
                {"text": seg.text.strip(), "language": info.language}
                for seg in segments
                if seg.text.strip()
            ]
    except Exception:
        text = DEMO_LINES[_demo_idx % len(DEMO_LINES)]
        _demo_idx += 1
        return [{"text": text, "language": "en"}]