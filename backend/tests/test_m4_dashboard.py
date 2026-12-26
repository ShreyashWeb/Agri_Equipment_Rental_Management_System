"""M4: owner/manager dashboard numbers, role guards, held deposits, machine busy%, dues by village, CSV export."""
from datetime import datetime, timedelta
from decimal import Decimal

from app.models import Bill, Breakdown, DieselLog, ServiceLog, ToolRental
from app.services.dashboard import resolve_range
from app.timeutil import IST, now_utc
from tests.factories import make_booking, make_farmer_with_field, make_resource, make_user, reserve


def test_operator_and_staff_cannot_open_dashboard(client, db, auth_as):
    op = make_user(db, role="operator")
    staff = make_user(db, role="staff")

    assert client.get(
        "/api/v1/dashboard?range=today",
        headers=auth_as(op, provider="password", email_verified=False),
    ).status_code == 403
    assert client.get("/api/v1/dashboard?range=today", headers=auth_as(staff)).status_code == 403
    assert client.get("/api/v1/dashboard/export?range=today", headers=auth_as(staff)).status_code == 403


def test_dashboard_metrics_match_seeded_data_and_csv_export(client, db, auth_as):
    owner = make_user(db, role="owner")
    mgr = make_user(db, role="manager")
    staff = make_user(db, role="staff")

    earning_tractor = make_resource(db, "tractor")
    idle_harvester = make_resource(db, "harvester")
    sprayer = make_resource(db, "tool", "sprayer")

    now_ist = now_utc().astimezone(IST)
    today_start = now_ist.replace(hour=6, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(hours=6, minutes=30)  # 6.5h out of 13h -> 50% busy!

    b1 = make_booking(db, today_start, today_end, service="seed_drill")
    reserve(db, b1, earning_tractor)
    bill1 = Bill(farmer_id=b1.farmer_id, booking_id=b1.id, total_paise=270000, paid_paise=100000, status="part_paid")
    db.add(bill1)

    b2 = make_booking(db, today_start, today_start + timedelta(hours=2), service="rotavator")
    bill2 = Bill(farmer_id=b2.farmer_id, booking_id=b2.id, total_paise=200000, paid_paise=200000, status="paid")
    db.add(bill2)

    # Running costs for earning_tractor: diesel 50000 + service 30000 + repair 20000 = 100000
    db.add(DieselLog(resource_id=earning_tractor.id, booking_id=b1.id, litres=Decimal("5.00"), amount_paise=50000, by_user=mgr.id))
    db.add(ServiceLog(resource_id=earning_tractor.id, engine_hours_at=Decimal("100.0"), cost_paise=30000))
    db.add(Breakdown(resource_id=earning_tractor.id, note="Belt", reported_by=mgr.id, repair_cost_paise=20000))

    # Held tool deposit (separate from dues & income!)
    b_tool = make_booking(db, today_start, today_start + timedelta(days=2), service="small_tool")
    db.add(
        ToolRental(
            booking_id=b_tool.id,
            resource_id=sprayer.id,
            out_at=today_start,
            due_at=today_start + timedelta(days=2),
            condition_out="Good",
            deposit_paise=100000,
            deposit_mode="cash",
            by_user_out=staff.id,
        )
    )
    db.flush()

    r = client.get("/api/v1/dashboard?range=today", headers=auth_as(owner))
    assert r.status_code == 200
    body = r.json()
    assert body["range"] == "today"
    assert body["from"].endswith("+05:30") and body["to"].endswith("+05:30")
    assert body["income_paise"] == 470000         # 270000 + 200000
    assert body["running_cost_paise"] == 100000   # 50000 + 30000 + 20000
    assert body["held_deposits_paise"] == 100000  # tracked separately

    by_id = {m["id"]: m for m in body["machines"]}
    assert by_id[earning_tractor.id]["income_paise"] == 270000
    assert by_id[earning_tractor.id]["cost_paise"] == 100000
    assert by_id[earning_tractor.id]["busy_percent"] == 50
    assert by_id[idle_harvester.id]["income_paise"] == 0
    assert by_id[idle_harvester.id]["busy_percent"] == 0

    # Only b1's village has unpaid dues (Rs 1,700); b2 is paid in full
    assert len(body["dues_by_village"]) == 1
    assert body["dues_by_village"][0]["due_paise"] == 170000

    # Manager can export CSV
    csv_resp = client.get("/api/v1/dashboard/export?range=today", headers=auth_as(mgr))
    assert csv_resp.status_code == 200
    assert "text/csv" in csv_resp.headers["content-type"]
    assert earning_tractor.name in csv_resp.text
    assert "4700.00" in csv_resp.text


def test_season_range_boundaries():
    s_kharif, e_kharif, _ = resolve_range("season", as_of=datetime(2027, 7, 15, 10, 0, tzinfo=IST))
    assert (s_kharif.month, s_kharif.day) == (6, 1) and (e_kharif.month, e_kharif.day) == (10, 31)

    s_rabi_dec, e_rabi_dec, _ = resolve_range("season", as_of=datetime(2026, 12, 26, 10, 0, tzinfo=IST))
    assert (s_rabi_dec.year, s_rabi_dec.month, s_rabi_dec.day) == (2026, 11, 1)
    assert (e_rabi_dec.year, e_rabi_dec.month, e_rabi_dec.day) == (2027, 3, 31)

    s_rabi_feb, e_rabi_feb, _ = resolve_range("season", as_of=datetime(2027, 2, 10, 10, 0, tzinfo=IST))
    assert (s_rabi_feb.year, s_rabi_feb.month, s_rabi_feb.day) == (2026, 11, 1)
    assert (e_rabi_feb.year, e_rabi_feb.month, e_rabi_feb.day) == (2027, 3, 31)
