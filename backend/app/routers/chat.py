"""Chat & Inbox routes: GET /api/v1/inbox, POST /api/v1/chat/simulate (manager), and /webhook/whatsapp."""
import hmac
import logging
from typing import Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from pydantic import BaseModel, Field as PydField
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.chat.agent import handle_incoming_message
from app.chat.whatsapp import (
    download_whatsapp_media,
    extract_webhook_messages,
    send_whatsapp_text,
    verify_hub_signature,
)
from app.config import get_settings
from app.db import get_db
from app.errors import ApiError
from app.models.activity import InboxItem
from app.models.core import User
from app.timeutil import IstDatetime

log = logging.getLogger("dharti.chat")

api_router = APIRouter(tags=["chat"])
webhook_router = APIRouter(tags=["whatsapp"])


class InboxItemOut(BaseModel):
    id: int
    kind: str
    farmer_id: int | None = None
    phone: str | None = None
    text: str | None = None
    status: str
    created_at: IstDatetime


class SimulateIn(BaseModel):
    phone: str = PydField(min_length=10, max_length=20)
    text: str = PydField(min_length=1, max_length=2000)


class SimulateOut(BaseModel):
    reply: str
    farmer_id: int | None = None
    booking_id: int | None = None


@api_router.get("/inbox", response_model=list[InboxItemOut])
def get_inbox(
    status: Literal["open", "done"] | None = Query(default=None),
    _: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> list[InboxItemOut]:
    stmt = select(InboxItem).order_by(InboxItem.created_at.desc(), InboxItem.id.desc())
    if status:
        stmt = stmt.where(InboxItem.status == status)
    items = db.scalars(stmt.limit(100)).all()
    return [
        InboxItemOut(
            id=i.id,
            kind=i.kind,
            farmer_id=i.farmer_id,
            phone=i.phone,
            text=i.text,
            status=i.status,
            created_at=i.created_at,
        )
        for i in items
    ]


@api_router.post("/chat/simulate", response_model=SimulateOut)
def simulate_chat(
    body: SimulateIn,
    _: User = Depends(require("manager")),  # Manager login strictly required
    db: Session = Depends(get_db),
) -> SimulateOut:
    result = handle_incoming_message(db, phone=body.phone, text=body.text)
    return SimulateOut(
        reply=result["reply"] or "",
        farmer_id=result["farmer_id"],
        booking_id=result["booking_id"],
    )


@webhook_router.get("/webhook/whatsapp")
def verify_whatsapp_webhook(
    mode: str | None = Query(default=None, alias="hub.mode"),
    token: str | None = Query(default=None, alias="hub.verify_token"),
    challenge: str | None = Query(default=None, alias="hub.challenge"),
) -> Response:
    settings = get_settings()
    if (
        mode == "subscribe"
        and settings.whatsapp_verify_token
        and token
        and hmac.compare_digest(token, settings.whatsapp_verify_token)
        and challenge is not None
    ):
        return Response(content=challenge, media_type="text/plain", status_code=200)
    raise ApiError(403, "forbidden", "Invalid verify token")


@webhook_router.post("/webhook/whatsapp")
async def receive_whatsapp_webhook(
    request: Request,
    db: Session = Depends(get_db),
) -> dict:
    raw_body = await request.body()
    signature = request.headers.get("X-Hub-Signature-256")
    settings = get_settings()
    if not verify_hub_signature(raw_body, signature, settings.whatsapp_app_secret):
        raise ApiError(403, "forbidden", "Invalid webhook signature")

    payload = await request.json()
    messages = extract_webhook_messages(payload)
    processed = 0
    for msg in messages:
        audio_bytes: bytes | None = None
        mime_type = msg.get("mime_type") or "audio/ogg"
        if msg["kind"] == "audio" and msg.get("media_id"):
            try:
                audio_bytes, mime_type = download_whatsapp_media(msg["media_id"])
            except Exception as exc:
                log.warning("Failed to download WhatsApp media %s: %s", msg["media_id"], exc)
                # Fall through with empty text so the error/handover lands safely in inbox
                msg["text"] = "[voice note download failed]"

        res = handle_incoming_message(
            db,
            phone=msg["phone"],
            text=msg.get("text"),
            audio_bytes=audio_bytes,
            mime_type=mime_type,
            wa_message_id=msg["wa_message_id"],
        )
        if not res["duplicate"] and res["reply"]:
            send_whatsapp_text(msg["phone"], res["reply"])
            processed += 1

    return {"status": "ok", "processed": processed}
