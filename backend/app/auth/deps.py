"""FastAPI auth dependencies: verify Firebase ID token, look up user & role in PostgreSQL."""
from collections.abc import Callable

from fastapi import Depends
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.auth import firebase as fb
from app.db import get_db
from app.errors import ApiError
from app.models.core import User

_bearer = HTTPBearer(auto_error=False)


def current_user(
    cred: HTTPAuthorizationCredentials | None = Depends(_bearer),
    db: Session = Depends(get_db),
) -> User:
    if cred is None or cred.scheme.lower() != "bearer" or not cred.credentials:
        raise ApiError(401, "invalid_token", "Invalid token")

    try:
        claims = fb.verify_firebase_token(cred.credentials)
    except Exception:
        raise ApiError(401, "invalid_token", "Invalid token")

    uid = claims.get("uid") or claims.get("sub")
    if not uid:
        raise ApiError(401, "invalid_token", "Invalid token")

    user = db.scalar(select(User).where(User.firebase_uid == uid, User.active.is_(True)))
    if user is None:
        raise ApiError(403, "not_registered", "Not registered")

    provider = (claims.get("firebase") or {}).get("sign_in_provider")
    if user.role != "operator" and provider == "password" and not claims.get("email_verified"):
        raise ApiError(403, "forbidden", "Verify your email first")

    return user


def require(*roles: str) -> Callable[[User], User]:
    """Require the signed-in user to have one of the given roles (from the DB, never the client)."""
    allowed = set(roles)

    def _check(user: User = Depends(current_user)) -> User:
        if user.role not in allowed:
            raise ApiError(403, "forbidden", "Not allowed")
        return user

    return _check
