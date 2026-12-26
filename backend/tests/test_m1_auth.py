"""M1: Firebase token verification, roles, email verification, GET /me, and add_user audit_log."""
import pytest
from fastapi import APIRouter, Depends
from fastapi.testclient import TestClient
from sqlalchemy import select

from app.auth import firebase as fb
from app.auth.deps import require
from app.db import get_db
from app.main import create_app
from app.models import AuditLog, User
from scripts.add_user import upsert_user
from tests.factories import make_user


def _mock_token(monkeypatch, claims: dict | Exception):
    def _verify(token: str):
        if isinstance(claims, Exception):
            raise claims
        return claims

    monkeypatch.setattr(fb, "verify_firebase_token", _verify)


def test_missing_token_gives_401(client):
    r = client.get("/api/v1/me")
    assert r.status_code == 401
    assert r.json() == {"error": "invalid_token", "message": "Invalid token"}


def test_invalid_or_revoked_token_gives_401(client, monkeypatch):
    _mock_token(monkeypatch, ValueError("Token revoked"))
    r = client.get("/api/v1/me", headers={"Authorization": "Bearer bad-token"})
    assert r.status_code == 401
    assert r.json() == {"error": "invalid_token", "message": "Invalid token"}


def test_unregistered_uid_gives_403(client, monkeypatch):
    _mock_token(monkeypatch, {"uid": "unknown-uid", "firebase": {"sign_in_provider": "google.com"}})
    r = client.get("/api/v1/me", headers={"Authorization": "Bearer valid"})
    assert r.status_code == 403
    assert r.json() == {"error": "not_registered", "message": "Not registered"}


def test_inactive_user_gives_403(client, db, monkeypatch):
    user = make_user(db, role="staff", active=False)
    _mock_token(monkeypatch, {"uid": user.firebase_uid, "firebase": {"sign_in_provider": "google.com"}})
    r = client.get("/api/v1/me", headers={"Authorization": "Bearer valid"})
    assert r.status_code == 403
    assert r.json() == {"error": "not_registered", "message": "Not registered"}


@pytest.mark.parametrize("role", ["owner", "manager", "staff"])
def test_unverified_password_login_blocked_for_office_roles(client, db, monkeypatch, role):
    user = make_user(db, role=role)
    _mock_token(
        monkeypatch,
        {"uid": user.firebase_uid, "email_verified": False, "firebase": {"sign_in_provider": "password"}},
    )
    r = client.get("/api/v1/me", headers={"Authorization": "Bearer valid"})
    assert r.status_code == 403
    assert r.json()["error"] == "forbidden"


def test_unverified_password_login_allowed_for_operator(client, db, monkeypatch):
    op = make_user(db, role="operator", name="Ramesh")
    _mock_token(
        monkeypatch,
        {"uid": op.firebase_uid, "email_verified": False, "firebase": {"sign_in_provider": "password"}},
    )
    r = client.get("/api/v1/me", headers={"Authorization": "Bearer valid"})
    assert r.status_code == 200
    assert r.json() == {"id": op.id, "name": "Ramesh", "role": "operator", "email": None}


def test_get_me_returns_db_role_and_ignores_client_headers(client, db, monkeypatch):
    user = make_user(db, role="staff", name="Asha", email="asha@example.com")
    _mock_token(
        monkeypatch,
        {"uid": user.firebase_uid, "email_verified": True, "firebase": {"sign_in_provider": "google.com"}},
    )
    r = client.get(
        "/api/v1/me?role=owner",
        headers={"Authorization": "Bearer valid", "X-Role": "owner"},
    )
    assert r.status_code == 200
    assert r.json() == {"id": user.id, "name": "Asha", "role": "staff", "email": "asha@example.com"}


def test_require_roles_enforces_db_role(db, monkeypatch):
    app = create_app()
    router = APIRouter()

    @router.get("/owner-only")
    def owner_only(user: User = Depends(require("owner", "manager"))):
        return {"role": user.role}

    app.include_router(router)
    app.dependency_overrides[get_db] = lambda: db
    c = TestClient(app)

    op = make_user(db, role="operator")
    mgr = make_user(db, role="manager")

    _mock_token(monkeypatch, {"uid": op.firebase_uid, "firebase": {"sign_in_provider": "password"}})
    denied = c.get("/owner-only", headers={"Authorization": "Bearer t"})
    assert denied.status_code == 403
    assert denied.json() == {"error": "forbidden", "message": "Not allowed"}

    _mock_token(monkeypatch, {"uid": mgr.firebase_uid, "firebase": {"sign_in_provider": "google.com"}})
    ok = c.get("/owner-only", headers={"Authorization": "Bearer t"})
    assert ok.status_code == 200
    assert ok.json() == {"role": "manager"}


def test_add_user_creates_updates_deactivates_and_audits(client, db, monkeypatch):
    # Create
    user, action = upsert_user(db, uid="fb-asha", name="Asha", role="staff", email="asha@example.com")
    assert action == "user_created"
    assert (user.name, user.role, user.active) == ("Asha", "staff", True)

    # Role change
    user, action = upsert_user(db, uid="fb-asha", role="manager", reason="Promoted to manager")
    assert action == "user_role_changed"
    assert user.role == "manager"

    # Deactivate
    user, action = upsert_user(db, uid="fb-asha", active=False, reason="On leave")
    assert action == "user_status_changed"
    assert user.active is False

    # Check audit_log entries
    logs = list(db.scalars(
        select(AuditLog).where(AuditLog.entity == "user", AuditLog.entity_id == user.id).order_by(AuditLog.id)
    ))
    assert [l.action for l in logs] == ["user_created", "user_role_changed", "user_status_changed"]
    assert logs[0].before is None and logs[0].after["role"] == "staff"
    assert logs[1].before["role"] == "staff" and logs[1].after["role"] == "manager"
    assert logs[1].reason == "Promoted to manager"
    assert logs[2].before["active"] is True and logs[2].after["active"] is False

    # Deactivated user is now blocked by auth
    _mock_token(monkeypatch, {"uid": "fb-asha", "firebase": {"sign_in_provider": "google.com"}})
    r = client.get("/api/v1/me", headers={"Authorization": "Bearer valid"})
    assert r.status_code == 403
    assert r.json()["error"] == "not_registered"

    # Invalid role rejected
    with pytest.raises(ValueError):
        upsert_user(db, uid="fb-bad", name="Bad", role="superadmin")
