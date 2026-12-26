"""Voice transcription backup using Groq Whisper (when Gemini audio fails or is unavailable)."""
import httpx

from app.config import get_settings

GROQ_TRANSCRIBE_URL = "https://api.groq.com/openai/v1/audio/transcriptions"


def transcribe_with_groq(audio_bytes: bytes, mime_type: str = "audio/ogg") -> str:
    settings = get_settings()
    if not settings.groq_api_key:
        raise RuntimeError("GROQ_API_KEY is not set")

    ext = "ogg" if "ogg" in mime_type else ("mp3" if "mpeg" in mime_type or "mp3" in mime_type else "wav")
    resp = httpx.post(
        GROQ_TRANSCRIBE_URL,
        headers={"Authorization": f"Bearer {settings.groq_api_key}"},
        data={"model": "whisper-large-v3-turbo"},
        files={"file": (f"voice.{ext}", audio_bytes, mime_type)},
        timeout=20.0,
    )
    resp.raise_for_status()
    return (resp.json().get("text") or "").strip()
