"""WhatsApp Cloud API helpers: signature verification, webhook parsing, media download, and text reply."""
import hashlib
import hmac
import logging
from typing import Any

import httpx

from app.config import get_settings

log = logging.getLogger("dharti.whatsapp")
GRAPH_API_BASE = "https://graph.facebook.com/v21.0"


def verify_hub_signature(raw_body: bytes, signature_header: str | None, app_secret: str) -> bool:
    """Verify Meta's X-Hub-Signature-256 header using constant-time comparison."""
    if not app_secret or not signature_header:
        return False
    if not signature_header.startswith("sha256="):
        return False
    received = signature_header[len("sha256="):].strip()
    expected = hmac.new(app_secret.encode("utf-8"), raw_body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(received, expected)


def extract_webhook_messages(payload: dict[str, Any]) -> list[dict[str, Any]]:
    """Extract normalized incoming message dicts from a Meta WhatsApp webhook payload."""
    out: list[dict[str, Any]] = []
    for entry in payload.get("entry") or []:
        for change in entry.get("changes") or []:
            value = change.get("value") or {}
            for msg in value.get("messages") or []:
                wa_id = msg.get("id")
                sender = msg.get("from")
                msg_type = msg.get("type")
                if not sender or not wa_id:
                    continue
                if msg_type == "text":
                    text = (msg.get("text") or {}).get("body") or ""
                    out.append({"wa_message_id": wa_id, "phone": sender, "kind": "text", "text": text})
                elif msg_type == "audio":
                    audio = msg.get("audio") or {}
                    out.append(
                        {
                            "wa_message_id": wa_id,
                            "phone": sender,
                            "kind": "audio",
                            "media_id": audio.get("id"),
                            "mime_type": audio.get("mime_type") or "audio/ogg",
                        }
                    )
    return out


def download_whatsapp_media(media_id: str) -> tuple[bytes, str]:
    """Download WhatsApp voice note bytes by media_id."""
    settings = get_settings()
    if not settings.whatsapp_token:
        raise RuntimeError("WHATSAPP_TOKEN is not set")
    headers = {"Authorization": f"Bearer {settings.whatsapp_token}"}
    meta = httpx.get(f"{GRAPH_API_BASE}/{media_id}", headers=headers, timeout=10.0)
    meta.raise_for_status()
    info = meta.json()
    media_url = info["url"]
    mime_type = info.get("mime_type") or "audio/ogg"
    blob = httpx.get(media_url, headers=headers, timeout=20.0)
    blob.raise_for_status()
    return blob.content, mime_type


def send_whatsapp_text(to_phone: str, body: str) -> bool:
    """Send a free-form WhatsApp reply (works inside the 24-hour customer service window)."""
    settings = get_settings()
    if not settings.whatsapp_token or not settings.whatsapp_phone_number_id:
        log.info("WhatsApp credentials not configured; skipping outbound message to %s", to_phone)
        return False
    url = f"{GRAPH_API_BASE}/{settings.whatsapp_phone_number_id}/messages"
    try:
        resp = httpx.post(
            url,
            headers={"Authorization": f"Bearer {settings.whatsapp_token}"},
            json={
                "messaging_product": "whatsapp",
                "to": to_phone,
                "type": "text",
                "text": {"body": body},
            },
            timeout=10.0,
        )
        return 200 <= resp.status_code < 300
    except Exception:
        log.exception("Failed to send WhatsApp text to %s", to_phone)
        return False
