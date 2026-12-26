"""M0: app skeleton - health check, one error format, CORS, Asia/Kolkata times."""
from datetime import datetime, timezone

import pytest
from fastapi import APIRouter
from fastapi.testclient import TestClient
from pydantic import BaseModel, ValidationError

from app.errors import ApiError
from app.main import create_app
from app.timeutil import InputDatetime, IstDatetime, ist_iso


def test_health_ok(client):
    r = client.get("/api/v1/health")
    assert r.status_code == 200
    body = r.json()
    assert body["status"] == "ok" and body["db"] == "ok"
    assert body["time"].endswith("+05:30")


def test_unknown_route_uses_error_format(client):
    r = client.get("/api/v1/nope")
    assert r.status_code == 404
    assert r.json() == {"error": "not_found", "message": "Not Found"}


@pytest.fixture
def probe_client():
    """A fresh app with two probe routes to exercise the error handlers."""
    app = create_app()
    router = APIRouter()

    class Body(BaseModel):
        farmer_id: int
        start_at: InputDatetime

    @router.post("/probe")
    def probe(body: Body):
        return {"ok": True}

    @router.get("/probe/clash")
    def clash():
        raise ApiError(409, "slot_taken", "Tractor 3 is already booked", next_free="2027-06-20T11:30:00+05:30")

    @router.get("/probe/crash")
    def crash():
        raise RuntimeError("boom")

    app.include_router(router)
    return TestClient(app, raise_server_exceptions=False)


def test_api_error_shape_matches_contract(probe_client):
    r = probe_client.get("/probe/clash")
    assert r.status_code == 409
    assert r.json() == {"error": "slot_taken", "message": "Tractor 3 is already booked",
                        "next_free": "2027-06-20T11:30:00+05:30"}


def test_validation_error_lists_fields(probe_client):
    r = probe_client.post("/probe", json={"start_at": "2027-06-20T06:00:00"})  # no farmer_id, naive time
    assert r.status_code == 422
    body = r.json()
    assert body["error"] == "validation_error"
    assert {f["field"] for f in body["fields"]} == {"farmer_id", "start_at"}


def test_unexpected_error_hides_details(probe_client):
    r = probe_client.get("/probe/crash")
    assert r.status_code == 500
    assert r.json() == {"error": "internal_error", "message": "Something went wrong"}


def test_cors_allows_only_frontend_origin(probe_client):
    ok = probe_client.options("/probe", headers={"Origin": "http://localhost:3000",
                                                 "Access-Control-Request-Method": "POST"})
    assert ok.headers.get("access-control-allow-origin") == "http://localhost:3000"
    bad = probe_client.options("/probe", headers={"Origin": "http://evil.example",
                                                  "Access-Control-Request-Method": "POST"})
    assert "access-control-allow-origin" not in bad.headers


def test_times_are_shown_in_ist():
    assert ist_iso(datetime(2027, 6, 20, 0, 30, tzinfo=timezone.utc)) == "2027-06-20T06:00:00+05:30"

    class Out(BaseModel):
        start_at: IstDatetime

    assert Out(start_at=datetime(2027, 6, 20, 0, 30, tzinfo=timezone.utc)).model_dump(mode="json") == \
        {"start_at": "2027-06-20T06:00:00+05:30"}


def test_naive_times_are_rejected():
    with pytest.raises(ValueError):
        ist_iso(datetime(2027, 6, 20, 6, 0))

    class In(BaseModel):
        start_at: InputDatetime

    with pytest.raises(ValidationError):
        In(start_at="2027-06-20T06:00:00")
    assert In(start_at="2027-06-20T06:00:00+05:30").start_at.utcoffset().total_seconds() == 19800
