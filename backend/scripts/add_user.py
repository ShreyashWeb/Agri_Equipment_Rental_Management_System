"""Add, update role, or deactivate a user in PostgreSQL (and record the change in audit_log).

Usage (from backend/):
    python -m scripts.add_user --uid <firebase_uid> --name "Asha" --role manager --email asha@example.com
    python -m scripts.add_user --uid <firebase_uid> --role owner --reason "Promoted"
    python -m scripts.add_user --uid <firebase_uid> --deactivate --reason "Left company"
"""
import argparse
import sys

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db import get_sessionmaker
from app.models.core import User
from app.models.enums import ROLES
from app.services.audit import log_audit


def _snapshot(user: User) -> dict:
    return {
        "id": user.id,
        "firebase_uid": user.firebase_uid,
        "name": user.name,
        "email": user.email,
        "role": user.role,
        "active": user.active,
    }


def upsert_user(
    db: Session,
    *,
    uid: str,
    name: str | None = None,
    role: str | None = None,
    email: str | None = None,
    active: bool | None = None,
    reason: str | None = None,
    actor_user_id: int | None = None,
) -> tuple[User, str]:
    """Create or update a user by firebase_uid and write an audit_log row.

    Returns (user, action).
    """
    uid = uid.strip()
    if not uid:
        raise ValueError("uid is required")
    if role is not None and role not in ROLES:
        raise ValueError(f"role must be one of {ROLES}, got {role!r}")

    existing = db.scalar(select(User).where(User.firebase_uid == uid))
    if existing is None:
        if not name or not role:
            raise ValueError("Creating a new user requires both --name and --role")
        user = User(
            firebase_uid=uid,
            name=name.strip(),
            email=email.strip() if email else None,
            role=role,
            active=True if active is None else active,
        )
        db.add(user)
        db.flush()
        log_audit(
            db,
            action="user_created",
            entity="user",
            entity_id=user.id,
            user_id=actor_user_id,
            reason=reason,
            before=None,
            after=_snapshot(user),
        )
        return user, "user_created"

    before = _snapshot(existing)
    role_changed = role is not None and role != existing.role
    active_changed = active is not None and active != existing.active

    if name is not None:
        existing.name = name.strip()
    if email is not None:
        existing.email = email.strip() or None
    if role is not None:
        existing.role = role
    if active is not None:
        existing.active = active

    db.flush()
    after = _snapshot(existing)

    if before == after:
        return existing, "no_change"

    if role_changed:
        action = "user_role_changed"
    elif active_changed:
        action = "user_status_changed"
    else:
        action = "user_updated"

    log_audit(
        db,
        action=action,
        entity="user",
        entity_id=existing.id,
        user_id=actor_user_id,
        reason=reason,
        before=before,
        after=after,
    )
    return existing, action


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Add or update a Dharti Agri Rentals user")
    parser.add_argument("--uid", required=True, help="Firebase UID")
    parser.add_argument("--name", help="Full name (required when creating a user)")
    parser.add_argument("--role", choices=ROLES, help="User role (required when creating a user)")
    parser.add_argument("--email", help="Email address (optional)")
    group = parser.add_mutually_exclusive_group()
    group.add_argument("--deactivate", action="store_true", help="Mark user inactive")
    group.add_argument("--activate", action="store_true", help="Mark user active")
    parser.add_argument("--reason", help="Reason recorded in audit_log")
    args = parser.parse_args(argv)

    active: bool | None = None
    if args.deactivate:
        active = False
    elif args.activate:
        active = True

    SessionLocal = get_sessionmaker()
    with SessionLocal() as db:
        try:
            user, action = upsert_user(
                db,
                uid=args.uid,
                name=args.name,
                role=args.role,
                email=args.email,
                active=active,
                reason=args.reason,
            )
            db.commit()
        except ValueError as exc:
            db.rollback()
            print(f"Error: {exc}", file=sys.stderr)
            return 2

    print(f"{action}: id={user.id} uid={user.firebase_uid} name={user.name!r} role={user.role} active={user.active}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
