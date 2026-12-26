"""WhatsApp chat, staff inbox, outgoing messages, uploads and audit log."""
from datetime import datetime
from typing import Any

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Integer, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models._common import now_ts, one_of, tstz
from app.models.enums import (
    INBOX_KINDS, INBOX_STATUSES, MESSAGE_DIRECTIONS, MESSAGE_KINDS, NOTIFICATION_KINDS, NOTIFICATION_STATUSES,
    UPLOAD_TYPES,
)


class InboxItem(Base):
    """Nothing is lost: AI errors, handovers, missed calls and unknown numbers land here for staff."""
    __tablename__ = "inbox_items"
    __table_args__ = (one_of("kind", INBOX_KINDS), one_of("status", INBOX_STATUSES))

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kind: Mapped[str] = mapped_column(Text)
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    phone: Mapped[str | None] = mapped_column(Text)
    text: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default="open", index=True)
    handled_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    handled_at: Mapped[datetime | None] = tstz()
    created_at: Mapped[datetime] = now_ts()


class ChatMessage(Base):
    __tablename__ = "chat_messages"
    __table_args__ = (one_of("direction", MESSAGE_DIRECTIONS), one_of("kind", MESSAGE_KINDS))

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    wa_message_id: Mapped[str | None] = mapped_column(Text, unique=True)  # repeated ids are ignored
    phone: Mapped[str] = mapped_column(Text, index=True)
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    direction: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text, server_default="text")
    text: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = now_ts()


class ChatSession(Base):
    """Per phone: the booking draft waiting for the farmer's "haan"."""
    __tablename__ = "chat_sessions"

    phone: Mapped[str] = mapped_column(Text, primary_key=True)
    farmer_id: Mapped[int | None] = mapped_column(ForeignKey("farmers.id"))
    draft: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    updated_at: Mapped[datetime] = now_ts()


class Notification(Base):
    """Outbox for WhatsApp messages (Hindi confirmations, delays, reminders)."""
    __tablename__ = "notifications"
    __table_args__ = (one_of("kind", NOTIFICATION_KINDS), one_of("status", NOTIFICATION_STATUSES))

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    kind: Mapped[str] = mapped_column(Text)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"), index=True)
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    bill_id: Mapped[int | None] = mapped_column(ForeignKey("bills.id"))
    phone: Mapped[str | None] = mapped_column(Text)
    body: Mapped[str] = mapped_column(Text)
    template: Mapped[str | None] = mapped_column(Text)
    status: Mapped[str] = mapped_column(Text, server_default="queued", index=True)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = now_ts()
    sent_at: Mapped[datetime | None] = tstz()


class Upload(Base):
    __tablename__ = "uploads"
    __table_args__ = (
        one_of("content_type", UPLOAD_TYPES),
        CheckConstraint("size_bytes > 0", name="size_positive"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True)  # random, never the user's file name
    content_type: Mapped[str] = mapped_column(Text)
    size_bytes: Mapped[int] = mapped_column(Integer)
    uploaded_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = now_ts()


class AuditLog(Base):
    __tablename__ = "audit_log"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    action: Mapped[str] = mapped_column(Text, index=True)
    entity: Mapped[str] = mapped_column(Text)
    entity_id: Mapped[int | None] = mapped_column(BigInteger)
    reason: Mapped[str | None] = mapped_column(Text)
    before: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    after: Mapped[dict[str, Any] | None] = mapped_column(JSONB)
    at: Mapped[datetime] = now_ts()
