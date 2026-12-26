"""M3: uploads, operator job ownership, meter billing, engine_hours, stuck-time waiver, diesel, breakdowns."""
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import select

from app.config import get_settings
from app.models import AuditLog, Notification
from app.timeutil import IST, now_utc
from tests.factories import make_farmer_with_field, make_resource, make_user

# Minimal valid PNG header (8-byte signature + IHDR chunk bytes)
VALID_PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def test_upload_validates_magic_bytes_size_and_requires_login_to_view(client, db, auth_as, tmp_path, monkeypatch):
    monkeypatch.setattr(get_settings(), "upload_dir", str(tmp_path))
    op = make_user(db, role="operator")
    owner = make_user(db, role="owner")
    op_headers = auth_as(op, provider="password", email_verified=False)

    # Fake .jpg containing plain text -> 415
    bad_type = client.post(
        "/api/v1/uploads",
        files={"file": ("evil.jpg", b"not actually a jpeg", "image/jpeg")},
        headers=op_headers,
    )
    assert bad_type.status_code == 415
    assert bad_type.json()["error"] == "unsupported_file"

    # Too large (> 5 MB) -> 413
    too_big = client.post(
        "/api/v1/uploads",
        files={"file": ("big.png", VALID_PNG + b"\x00" * (5 * 1024 * 1024 + 10), "image/png")},
        headers=op_headers,
    )
    assert too_big.status_code == 413
    assert too_big.json()["error"] == "file_too_large"

    # Valid PNG -> 201
    ok = client.post(
        "/api/v1/uploads",
        files={"file": ("field.png", VALID_PNG, "image/png")},
        headers=op_headers,
    )
    assert ok.status_code == 201
    url = ok.json()["url"]
    assert ok.json()["content_type"] == "image/png"
    assert not ok.json()["name"].startswith("field")

    # Viewing without login -> 401
    assert client.get(url).status_code == 401

    # Viewing with login -> 200 + exact bytes
    view = client.get(url, headers=auth_as(owner))
    assert view.status_code == 200
    assert view.headers["content-type"] == "image/png"
    assert view.content == VALID_PNG


def test_operator_job_flow_ownership_meter_billing_engine_hours_and_waiver(client, db, auth_as):
    tractor = make_resource(db, "tractor")
    tractor.engine_hours = Decimal("100.0")
    make_resource(db, "implement", "rotavator")
    op1_res = make_resource(db, "operator")
    op2_res = make_resource(db, "operator")
    op1_user = op1_res.user
    op2_user = op2_res.user

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    mgr = make_user(db, role="manager")
    db.flush()

    b_id = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "rotavator",
              "hours": 3.0, "start_at": "2027-06-20T06:00:00+05:30"},
        headers=auth_as(staff),
    ).json()["id"]

    # Another operator cannot start this job -> 403
    assert client.post(
        f"/api/v1/jobs/{b_id}/start",
        json={"meter_start": 100.0},
        headers=auth_as(op2_user, provider="password", email_verified=False),
    ).status_code == 403

    # Assigned operator starts job
    op1_headers = auth_as(op1_user, provider="password", email_verified=False)
    st = client.post(f"/api/v1/jobs/{b_id}/start", json={"meter_start": 100.0}, headers=op1_headers)
    assert st.status_code == 200 and st.json()["status"] == "in_progress"

    # End meter below start meter -> 400
    bad_meter = client.post(
        f"/api/v1/jobs/{b_id}/complete",
        json={"meter_end": 99.5, "stuck_minutes": 0},
        headers=op1_headers,
    )
    assert bad_meter.status_code == 400

    # Complete with 3.5 hours and 30 stuck minutes
    comp = client.post(
        f"/api/v1/jobs/{b_id}/complete",
        json={"meter_end": 103.5, "stuck_minutes": 30, "photo_url": "/api/v1/uploads/test.png"},
        headers=op1_headers,
    )
    assert comp.status_code == 200
    assert comp.json()["hours_worked"] == 3.5
    assert comp.json()["stuck_minutes"] == 30

    # Confirm -> creates bill matching meter readings (3.5 * Rs 1000 = Rs 3500) & updates tractor engine_hours
    conf = client.post(
        f"/api/v1/jobs/{b_id}/confirm",
        json={"farmer_name": farmer.name},
        headers=op1_headers,
    )
    assert conf.status_code == 200
    bill_id = conf.json()["bill_id"]
    assert conf.json()["total_paise"] == 350000

    db.refresh(tractor)
    assert tractor.engine_hours == Decimal("103.5")

    # Bill shows stuck_minutes
    bill_detail = client.get(f"/api/v1/bills/{bill_id}", headers=auth_as(mgr)).json()
    assert bill_detail["stuck_minutes"] == 30
    assert bill_detail["total_paise"] == 350000

    # Staff cannot waive stuck time -> 403
    assert client.post(
        f"/api/v1/jobs/{b_id}/waive-stuck",
        json={"waive_minutes": 30, "reason": "Mud"},
        headers=auth_as(staff),
    ).status_code == 403

    # Manager cannot waive more than recorded stuck_minutes -> 400
    assert client.post(
        f"/api/v1/jobs/{b_id}/waive-stuck",
        json={"waive_minutes": 45, "reason": "Mud"},
        headers=auth_as(mgr),
    ).status_code == 400

    # Manager waives 30 min -> reduces rotavator bill by Rs 500 (50000 paise) and logs audit_log
    waive = client.post(
        f"/api/v1/jobs/{b_id}/waive-stuck",
        json={"waive_minutes": 30, "reason": "Heavy mud after rain"},
        headers=auth_as(mgr),
    )
    assert waive.status_code == 200
    assert waive.json()["new_total_paise"] == 300000
    assert waive.json()["stuck_waived_minutes"] == 30

    updated_bill = client.get(f"/api/v1/bills/{bill_id}", headers=auth_as(mgr)).json()
    assert updated_bill["total_paise"] == 300000
    assert updated_bill["stuck_waived_minutes"] == 30
    assert len(updated_bill["lines"]) == 2 and updated_bill["lines"][1]["amount_paise"] == -50000

    audit = db.scalar(select(AuditLog).where(AuditLog.action == "stuck_time_waived"))
    assert audit is not None and audit.reason == "Heavy mud after rain"


def test_diesel_and_breakdown_notifies_waiting_farmers(client, db, auth_as):
    tractor = make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    op_res = make_resource(db, "operator")
    op_user = op_res.user
    staff = make_user(db, role="staff")

    f1, field1 = make_farmer_with_field(db)
    f2, field2 = make_farmer_with_field(db)
    f1.village.travel_minutes = 0
    f2.village.travel_minutes = 0
    db.flush()

    tomorrow = (now_utc().astimezone(IST) + timedelta(days=1)).replace(hour=6, minute=0, second=0, microsecond=0)
    b1 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f1.id, "field_id": field1.id, "service": "seed_drill", "start_at": tomorrow.isoformat()},
        headers=auth_as(staff),
    ).json()["id"]
    b2 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f2.id, "field_id": field2.id, "service": "seed_drill",
              "start_at": (tomorrow + timedelta(hours=4)).isoformat()},
        headers=auth_as(staff),
    ).json()["id"]

    # Operator logs diesel
    op_headers = auth_as(op_user, provider="password", email_verified=False)
    diesel = client.post(
        "/api/v1/diesel",
        json={"resource_id": tractor.id, "booking_id": b1, "litres": 12.5, "amount_paise": 118750},
        headers=op_headers,
    )
    assert diesel.status_code == 201 and diesel.json()["litres"] == 12.5

    # Operator reports breakdown -> machine marked 'breakdown', both upcoming farmers listed & notified
    bd = client.post(
        "/api/v1/breakdowns",
        json={"resource_id": tractor.id, "booking_id": b1, "note": "Clutch plate failed"},
        headers=op_headers,
    )
    assert bd.status_code == 201
    body = bd.json()
    assert [a["booking_id"] for a in body["affected_bookings"]] == [b1, b2]
    assert all(a["notification_status"] == "queued" for a in body["affected_bookings"])

    db.refresh(tractor)
    assert tractor.status == "breakdown"

    notifs = list(db.scalars(select(Notification).where(Notification.kind == "breakdown_delay")))
    assert len(notifs) == 2
