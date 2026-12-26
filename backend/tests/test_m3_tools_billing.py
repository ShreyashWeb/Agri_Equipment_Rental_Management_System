"""M3: tool check-out/in (separate deposit, late fee & damage above deposit), bills, reminders, append-only payments."""
from datetime import datetime, timedelta

from sqlalchemy import select

from app.models import AuditLog, Bill, Payment
from tests.factories import make_farmer_with_field, make_resource, make_user


def test_tool_deposit_separate_until_checkin_and_refund_when_on_time(client, db, auth_as):
    make_resource(db, "tool", "sprayer")
    farmer, _ = make_farmer_with_field(db)
    mgr = make_user(db, role="manager")
    headers = auth_as(mgr)

    b_id = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "service": "small_tool", "tool_kind": "sprayer",
              "days": 2, "start_at": "2027-06-20T08:00:00+05:30"},
        headers=headers,
    ).json()["id"]

    # Manager can also check out tools (B12)
    out = client.post(
        f"/api/v1/tools/{b_id}/out",
        json={"condition_out": "Good", "deposit_mode": "cash"},
        headers=headers,
    )
    assert out.status_code == 201
    assert out.json()["deposit_paise"] == 100000
    assert out.json()["deposit_status"] == "held"

    # Deposit is separate from dues until check-in: NO bill and NO payment exist yet!
    assert db.scalar(select(Bill).where(Bill.booking_id == b_id)) is None
    assert list(db.scalars(select(Payment))) == []

    # On-time check-in (before due_at), no damage -> Rs 600 applied, Rs 400 refunded, Rs 0 due
    due_at = datetime.fromisoformat(out.json()["due_at"])
    checkin = client.post(
        f"/api/v1/tools/{b_id}/in",
        json={"condition_in": "Good", "damage_paise": 0, "returned_at": (due_at - timedelta(hours=1)).isoformat()},
        headers=headers,
    )
    assert checkin.status_code == 200
    body = checkin.json()
    assert body["late_days"] == 0
    assert body["deposit_status"] == "settled"
    assert body["deposit_applied_paise"] == 60000
    assert body["refund_paise"] == 40000
    assert body["total_paise"] == 60000
    assert body["due_paise"] == 0


def test_late_tool_return_and_damage_above_deposit_creates_due(client, db, auth_as):
    make_resource(db, "tool", "water_pump")
    farmer, _ = make_farmer_with_field(db)
    staff = make_user(db, role="staff")
    headers = auth_as(staff)

    b_id = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "service": "small_tool", "tool_kind": "water_pump",
              "days": 2, "start_at": "2027-06-20T08:00:00+05:30"},
        headers=headers,
    ).json()["id"]

    out = client.post(
        f"/api/v1/tools/{b_id}/out",
        json={"condition_out": "Working", "deposit_mode": "upi"},
        headers=headers,
    ).json()
    due_at = datetime.fromisoformat(out["due_at"])

    # Returned 26 hours late -> 2 late days (Rs 600) + Rs 200 damage + Rs 600 rental = Rs 1,400 vs Rs 1,000 deposit
    checkin = client.post(
        f"/api/v1/tools/{b_id}/in",
        json={
            "condition_in": "Pipe cracked",
            "damage_paise": 20000,
            "returned_at": (due_at + timedelta(hours=26)).isoformat(),
        },
        headers=headers,
    )
    assert checkin.status_code == 200
    body = checkin.json()
    assert body["late_days"] == 2
    assert body["late_fee_paise"] == 60000
    assert body["damage_paise"] == 20000
    assert body["deposit_applied_paise"] == 100000
    assert body["refund_paise"] == 0
    assert body["total_paise"] == 140000
    assert body["due_paise"] == 40000

    # Bill has separate lines for rental, late days, and damage
    bill = client.get(f"/api/v1/bills/{body['bill_id']}", headers=headers).json()
    assert bill["status"] == "part_paid"
    assert len(bill["lines"]) == 3
    assert [l["amount_paise"] for l in bill["lines"]] == [60000, 60000, 20000]


def test_payments_overpayment_rejected_reminders_and_immutable_reversals(client, db, auth_as):
    make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    op_res = make_resource(db, "operator")
    op_user = op_res.user

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    mgr = make_user(db, role="manager")
    owner = make_user(db, role="owner")
    db.flush()

    # Create & complete a Rs 2,700 seed drill job
    b_id = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=auth_as(staff),
    ).json()["id"]
    op_h = auth_as(op_user, provider="password", email_verified=False)
    client.post(f"/api/v1/jobs/{b_id}/start", json={"meter_start": 10.0}, headers=op_h)
    client.post(f"/api/v1/jobs/{b_id}/complete", json={"meter_end": 13.0, "acres_done": 3.0}, headers=op_h)
    bill_id = client.post(f"/api/v1/jobs/{b_id}/confirm", json={"farmer_name": farmer.name}, headers=op_h).json()["bill_id"]

    # Part payment Rs 1,000 by staff
    p1 = client.post(
        "/api/v1/payments",
        json={"bill_id": bill_id, "amount_paise": 100000, "mode": "upi", "reference": "UTR100"},
        headers=auth_as(staff),
    )
    assert p1.status_code == 201
    assert p1.json()["bill_status"] == "part_paid"
    assert p1.json()["due_paise"] == 170000
    p1_id = p1.json()["id"]

    # Payment above remaining balance (Rs 1,700.01) is rejected -> 400
    over = client.post(
        "/api/v1/payments",
        json={"bill_id": bill_id, "amount_paise": 170001, "mode": "cash"},
        headers=auth_as(staff),
    )
    assert over.status_code == 400

    # Due reminder works while unpaid/part_paid
    rem = client.post(f"/api/v1/bills/{bill_id}/remind", headers=auth_as(staff))
    assert rem.status_code == 200 and rem.json()["status"] == "queued"

    # Owner can view bills and payments, but cannot record a payment
    assert client.get("/api/v1/bills?status=part_paid", headers=auth_as(owner)).status_code == 200
    assert len(client.get(f"/api/v1/payments?bill_id={bill_id}", headers=auth_as(owner)).json()) == 1
    assert client.post(
        "/api/v1/payments",
        json={"bill_id": bill_id, "amount_paise": 10000, "mode": "cash"},
        headers=auth_as(owner),
    ).status_code == 403

    # Staff cannot reverse a payment -> 403
    assert client.post(
        f"/api/v1/payments/{p1_id}/reverse",
        json={"reason": "Typo"},
        headers=auth_as(staff),
    ).status_code == 403

    # Manager reverses p1 -> negative reversal row created, original untouched, due returns to 270000
    rev = client.post(
        f"/api/v1/payments/{p1_id}/reverse",
        json={"reason": "Wrong UTR entered"},
        headers=auth_as(mgr),
    )
    assert rev.status_code == 201
    assert rev.json()["amount_paise"] == -100000
    assert rev.json()["reverses_payment_id"] == p1_id
    assert rev.json()["bill_status"] == "unpaid"
    assert rev.json()["due_paise"] == 270000

    # Reversing the same payment twice -> 409
    assert client.post(
        f"/api/v1/payments/{p1_id}/reverse",
        json={"reason": "Again"},
        headers=auth_as(mgr),
    ).status_code == 409

    # Both original payment and reversal appear on the bill ledger
    payments_on_bill = client.get(f"/api/v1/bills/{bill_id}", headers=auth_as(owner)).json()["payments"]
    assert [p["amount_paise"] for p in payments_on_bill] == [100000, -100000]

    # Pay full amount -> paid, then reminder rejected
    full = client.post(
        "/api/v1/payments",
        json={"bill_id": bill_id, "amount_paise": 270000, "mode": "cash"},
        headers=auth_as(staff),
    )
    assert full.status_code == 201 and full.json()["bill_status"] == "paid" and full.json()["due_paise"] == 0
    assert client.post(f"/api/v1/bills/{bill_id}/remind", headers=auth_as(staff)).status_code == 400

    # Audit log captured both payments and the reversal
    actions = [a.action for a in db.scalars(select(AuditLog).where(AuditLog.entity == "payment").order_by(AuditLog.id))]
    assert actions == ["payment_recorded", "payment_reversed", "payment_recorded"]
