"""Audit log helper: records sensitive changes atomically inside the caller's DB transaction."""
from typing import Any

from sqlalchemy.orm import Session

from app.models.activity import AuditLog


def log_audit(
    db: Session,
    *,
    action: str,
    entity: str,
    entity_id: int | None = None,
    user_id: int | None = None,
    reason: str | None = None,
    before: dict[str, Any] | None = None,
    after: dict[str, Any] | None = None,
) -> AuditLog:
    entry = AuditLog(
        user_id=user_id,
        action=action,
        entity=entity,
        entity_id=entity_id,
        reason=reason,
        before=before,
        after=after,
    )
    db.add(entry)
    db.flush()
    return entry
