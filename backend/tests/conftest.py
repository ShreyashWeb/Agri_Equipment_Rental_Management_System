"""Test fixtures. Tests run against a real PostgreSQL database (TEST_DATABASE_URL),
because double booking is enforced by a PostgreSQL exclusion constraint."""
from collections.abc import Iterator

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session

from app.config import BACKEND_DIR, get_settings
from app.db import get_db


def _test_url() -> str:
    settings = get_settings()
    url = settings.test_database_url
    if not url:
        pytest.exit("TEST_DATABASE_URL is not set (see .env.example)", returncode=2)
    test_db = make_url(url).database or ""
    # The test database is wiped on every run: refuse anything that is not clearly a test database.
    if "test" not in test_db or (settings.database_url and make_url(settings.database_url).database == test_db):
        pytest.exit(f"Refusing to wipe database {test_db!r}: use a separate *_test database", returncode=2)
    return url


def alembic_config(url: str) -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.attributes["url"] = url
    return cfg


@pytest.fixture(scope="session")
def test_url() -> str:
    return _test_url()


@pytest.fixture(scope="session")
def engine(test_url: str) -> Iterator[Engine]:
    eng = create_engine(test_url, future=True)
    with eng.begin() as conn:
        conn.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
        conn.execute(text("CREATE SCHEMA public"))
    command.upgrade(alembic_config(test_url), "head")
    yield eng
    eng.dispose()


@pytest.fixture
def db(engine: Engine) -> Iterator[Session]:
    """A session whose work is rolled back after each test."""
    conn = engine.connect()
    trans = conn.begin()
    session = Session(bind=conn, join_transaction_mode="create_savepoint", expire_on_commit=False)
    try:
        yield session
    finally:
        session.close()
        trans.rollback()
        conn.close()


@pytest.fixture(autouse=True)
def _disable_live_osrm(monkeypatch):
    """Avoid real network calls to the public OSRM demo server during tests."""
    from app.services import travel

    monkeypatch.setattr(travel, "osrm_drive_minutes", lambda *args, **kwargs: None)


@pytest.fixture
def auth_as(monkeypatch):
    """Helper to mock Firebase token verification as any User row."""
    from app.auth import firebase as fb

    def _set(user, *, provider: str = "google.com", email_verified: bool = True) -> dict[str, str]:
        claims = {
            "uid": user.firebase_uid,
            "email_verified": email_verified,
            "firebase": {"sign_in_provider": provider},
        }
        monkeypatch.setattr(fb, "verify_firebase_token", lambda _token: claims)
        return {"Authorization": "Bearer test-token"}

    return _set


@pytest.fixture
def client(db: Session) -> Iterator[TestClient]:
    from app.main import app

    app.dependency_overrides[get_db] = lambda: db
    try:
        with TestClient(app) as c:
            yield c
    finally:
        app.dependency_overrides.clear()
