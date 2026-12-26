"""Firebase Admin SDK initialization and ID token verification."""
from pathlib import Path
from typing import Any

import firebase_admin
from firebase_admin import auth as fb_auth
from firebase_admin import credentials

from app.config import BACKEND_DIR, get_settings


def _ensure_firebase_app() -> firebase_admin.App:
    if firebase_admin._apps:
        return firebase_admin.get_app()

    settings = get_settings()
    cred_path = Path(settings.google_application_credentials)
    if not cred_path.is_absolute():
        cred_path = BACKEND_DIR / cred_path

    if not cred_path.is_file():
        raise RuntimeError(f"Firebase service account file not found: {cred_path}")

    cred = credentials.Certificate(str(cred_path))
    options = {"projectId": settings.firebase_project_id} if settings.firebase_project_id else None
    return firebase_admin.initialize_app(cred, options=options)


def verify_firebase_token(id_token: str) -> dict[str, Any]:
    """Verify a Firebase ID token on the server (including revocation check)."""
    _ensure_firebase_app()
    return fb_auth.verify_id_token(id_token, check_revoked=True)
