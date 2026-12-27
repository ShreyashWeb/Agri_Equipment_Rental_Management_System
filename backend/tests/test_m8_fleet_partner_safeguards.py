"""Tests for the 4 Fleet-Partner Safeguards:
1. Partner revenue-share split with dry-lease diesel deduction from immutable payments ledger
2. Automatic service-hour lockout & manager service-complete unlock
3. Tamper-proof job start handover proof (meter + GPS + start photo)
4. Guaranteed backup tractor auto-dispatch on breakdown
"""
from datetime import datetime, time, timedelta
from decimal import Decimal

from sqlalchemy import select

from app.models.booking import BookingResource
from app.timeutil import IST, now_utc, to_ist
from tests.factories import make_farmer_with_field, make_resource, make_user


def _tomorrow_morning_iso() -> str:
    d = to_ist(now_utc()).date() + timedelta(days=1)
    return datetime.combine(d, time(8, 0), tzinfo=IST).isoformat()


def test_service_hour_lockout_blocks_booking_until_service_completed(client, db, auth_as):
    t1 = make_resource(db, "tractor")
    t1.engine_hours = Decimal("500.0")
    t1.next_service_hours = Decimal("500.0")  # At service limit -> AUTO-LOCKED
    make_resource(db, "implement", "seed_drill")
    make_resource(db, "operator")

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    manager = make_user(db, role="manager")
    headers = auth_as(manager)
    db.flush()

    # Locked tractor cannot be booked
    r_blocked = client.post(
        "/api/v1/bookings",
        json={
            "farmer_id": farmer.id,
            "field_id": field.id,
            "service": "seed_drill",
            "start_at": _tomorrow_morning_iso(),
        },
        headers=headers,
    )
    assert r_blocked.status_code == 409

    # Maintenance screen flags it as service_locked=True
    m_res = client.get("/api/v1/maintenance", headers=headers)
    assert m_res.status_code == 200
    locked_alerts = [a for a in m_res.json()["alerts"] if a["resource_id"] == t1.id and a.get("service_locked")]
    assert len(locked_alerts) == 1

    # Manager logs completed service -> unlocks tractor (+250h)
    u_res = client.post(
        f"/api/v1/maintenance/{t1.id}/service-complete",
        json={"note": "Full 500h oil & filter service", "cost_paise": 250000, "interval_hours": 250},
        headers=headers,
    )
    assert u_res.status_code == 200
    assert u_res.json()["service_locked"] is False
    assert u_res.json()["next_service_hours"] == 750.0

    # Now booking succeeds!
    r_ok = client.post(
        "/api/v1/bookings",
        json={
            "farmer_id": farmer.id,
            "field_id": field.id,
            "service": "seed_drill",
            "start_at": _tomorrow_morning_iso(),
        },
        headers=headers,
    )
    assert r_ok.status_code == 201
    assert t1.name in r_ok.json()["resources"]


def test_breakdown_auto_dispatches_backup_tractor_and_notifies_farmer(client, db, auth_as):
    t1 = make_resource(db, "tractor")
    t2 = make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    op_res = make_resource(db, "operator")
    op_user = op_res.user

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    db.flush()

    # Create upcoming confirmed booking -> picks t1
    b_res = client.post(
        "/api/v1/bookings",
        json={
            "farmer_id": farmer.id,
            "field_id": field.id,
            "service": "seed_drill",
            "start_at": _tomorrow_morning_iso(),
        },
        headers=auth_as(staff),
    )
    assert b_res.status_code == 201
    booking_id = b_res.json()["id"]
    assert t1.name in b_res.json()["resources"]

    # Operator reports breakdown on t1 -> t2 is automatically dispatched!
    bd_res = client.post(
        "/api/v1/breakdowns",
        json={"resource_id": t1.id, "booking_id": booking_id, "note": "Clutch plate failed"},
        headers=auth_as(op_user),
    )
    assert bd_res.status_code == 201
    data = bd_res.json()
    assert data["reassigned_count"] == 1
    assert data["affected_bookings"][0]["backup_assigned"] == t2.name

    # Verify active reservation in DB is now t2, not t1
    active_ids = list(
        db.scalars(
            select(BookingResource.resource_id).where(
                BookingResource.booking_id == booking_id,
                BookingResource.active.is_(True),
            )
        ).all()
    )
    assert t2.id in active_ids
    assert t1.id not in active_ids


def test_partner_revenue_split_with_diesel_deduction_and_handover_proof(client, db, auth_as):
    t_partner = make_resource(db, "tractor")
    t_partner.owner_type = "partner"
    t_partner.partner_name = "Malwa 500-Tractor Fleet"
    t_partner.partner_share_pct = Decimal("80.00")
    t_partner.lease_mode = "dry_lease"

    make_resource(db, "implement", "seed_drill")
    op_res = make_resource(db, "operator")
    op_user = op_res.user

    farmer, field = make_farmer_with_field(db)  # 3 acres * Rs 900/acre = Rs 2,700 (270000 paise)
    farmer.village.travel_minutes = 0
    owner = make_user(db, role="owner")
    staff = make_user(db, role="staff")
    db.flush()

    today_slot = datetime.combine(to_ist(now_utc()).date(), time(9, 0), tzinfo=IST).isoformat()
    b_res = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "seed_drill", "start_at": today_slot},
        headers=auth_as(staff),
    )
    assert b_res.status_code == 201
    bid = b_res.json()["id"]

    # Operator starts with meter + GPS + start photo proof
    s_res = client.post(
        f"/api/v1/jobs/{bid}/start",
        json={
            "meter_start": 120.0,
            "lat": 22.7501,
            "lng": 75.9001,
            "start_photo_url": "/api/v1/uploads/start-meter.jpg",
        },
        headers=auth_as(op_user),
    )
    assert s_res.status_code == 200
    assert s_res.json()["start_photo_url"] == "/api/v1/uploads/start-meter.jpg"

    # Log Rs 700 diesel on this partner tractor
    d_res = client.post(
        "/api/v1/diesel",
        json={"resource_id": t_partner.id, "booking_id": bid, "litres": 7.5, "amount_paise": 70000},
        headers=auth_as(op_user),
    )
    assert d_res.status_code == 201

    # Complete & confirm job -> generates Rs 2,700 bill
    c_res = client.post(
        f"/api/v1/jobs/{bid}/complete",
        json={"meter_end": 123.0, "acres_done": 3.0, "stuck_minutes": 0},
        headers=auth_as(op_user),
    )
    assert c_res.status_code == 200

    cf_res = client.post(
        f"/api/v1/jobs/{bid}/confirm",
        json={"farmer_name": farmer.name},
        headers=auth_as(op_user),
    )
    assert cf_res.status_code == 200
    bill_id = cf_res.json()["bill_id"]
    total_paise = cf_res.json()["total_paise"]
    assert total_paise == 270000

    # Farmer pays full bill into immutable payments ledger
    p_res = client.post(
        "/api/v1/payments",
        json={"bill_id": bill_id, "amount_paise": 270000, "mode": "upi", "note": "Full UPI"},
        headers=auth_as(staff),
    )
    assert p_res.status_code == 201

    # Owner dashboard computes exact dry-lease 80/20 split:
    # Collected 270,000 - Diesel 70,000 - Operator Pay (3h * 15,000 = 45,000) = Net 155,000
    # -> Partner 124,000 (80%), Platform 31,000 (20%)
    dash = client.get("/api/v1/dashboard?range=today", headers=auth_as(owner))
    assert dash.status_code == 200
    settlements = dash.json()["partner_settlements"]
    assert len(settlements) == 1
    ps = settlements[0]
    assert ps["partner_name"] == "Malwa 500-Tractor Fleet"
    assert ps["gross_collected_paise"] == 270000
    assert ps["diesel_deducted_paise"] == 70000
    assert ps["operator_pay_deducted_paise"] == 45000
    assert ps["net_split_base_paise"] == 155000
    assert ps["partner_payout_paise"] == 124000
    assert ps["platform_commission_paise"] == 31000
    assert ps["verified_proof_jobs"] == 1


def test_public_whatsapp_confirm_link_dispute_and_confirm_without_login(client, db, auth_as):
    tractor = make_resource(db, "tractor")
    tractor.engine_hours = Decimal("100.0")
    make_resource(db, "implement", "seed_drill")
    op_res = make_resource(db, "operator")
    op_user = op_res.user

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    db.flush()

    slot = datetime.combine(to_ist(now_utc()).date(), time(10, 0), tzinfo=IST).isoformat()
    b_res = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "seed_drill", "start_at": slot},
        headers=auth_as(staff),
    )
    assert b_res.status_code == 201
    bid = b_res.json()["id"]

    assert (
        client.post(f"/api/v1/jobs/{bid}/start", json={"meter_start": 100.0}, headers=auth_as(op_user)).status_code
        == 200
    )

    comp = client.post(
        f"/api/v1/jobs/{bid}/complete",
        json={"meter_end": 102.5, "acres_done": 3.0, "stuck_minutes": 0},
        headers=auth_as(op_user),
    )
    assert comp.status_code == 200
    token = comp.json()["confirm_token"]
    assert token and token.startswith(f"bk-{bid}-")
    assert comp.json()["confirm_url"].endswith(f"/confirm/{token}")

    # Tampered token rejected (no login needed)
    assert client.get(f"/api/v1/jobs/confirm/bk-{bid}-0000000000000000").status_code == 404

    # Farmer opens public link with NO Authorization header
    pub = client.get(f"/api/v1/jobs/confirm/{token}")
    assert pub.status_code == 200
    assert pub.json()["farmer_name"] == farmer.name
    assert pub.json()["backend_bill_paise"] == 270000
    assert pub.json()["confirmed"] is False

    # Farmer can raise a dispute first -> recorded for manager
    disp = client.post(
        f"/api/v1/jobs/confirm/{token}",
        json={"action": "dispute", "note": "Check meter reading"},
    )
    assert disp.status_code == 200
    assert disp.json()["dispute_note"] == "Check meter reading"
    assert disp.json()["confirmed"] is False

    # Farmer taps Confirm Work -> locks bill & adds 2.5h to tractor engine_hours
    ok = client.post(f"/api/v1/jobs/confirm/{token}", json={"action": "confirm"})
    assert ok.status_code == 200
    assert ok.json()["confirmed"] is True
    db.refresh(tractor)
    assert tractor.engine_hours == Decimal("102.5")


def test_public_farmer_self_registration_and_bigha_conversion(client, db):
    from app.chat.agent import find_farmer_by_phone
    from tests.factories import make_village

    v = make_village(db)
    db.flush()

    # Public villages list works with no Authorization header
    v_res = client.get("/api/v1/public/villages")
    assert v_res.status_code == 200
    assert any(item["id"] == v.id for item in v_res.json())

    # Register farmer with 4 bigha -> auto-converted to acres (4 * 0.625 = 2.5 acres)
    reg = client.post(
        "/api/v1/public/register-farmer",
        json={
            "name": "Vikram Patidar",
            "phone": "9826012345",
            "village_id": v.id,
            "field_label": "Nadi wala khet",
            "area": 4,
            "unit": "bigha",
            "crop": "Soybean",
        },
    )
    assert reg.status_code == 201
    data = reg.json()
    assert data["name"] == "Vikram Patidar"
    assert data["whatsapp_number"] == "919826012345"
    assert data["area_acres"] == 2.5
    assert data["whatsapp_ready"] is True

    # Immediately recognized by WhatsApp bot phone lookup
    found = find_farmer_by_phone(db, "919826012345")
    assert found is not None
    assert found.name == "Vikram Patidar"

    # Duplicate phone rejected cleanly with 409
    dup = client.post(
        "/api/v1/public/register-farmer",
        json={
            "name": "Duplicate Farmer",
            "phone": "9826012345",
            "village_id": v.id,
            "field_label": "Home field",
            "area": 2,
            "unit": "acre",
        },
    )
    assert dup.status_code == 409
