"""M6: seed idempotency + full 5-step end-to-end demo story (09_TESTS_AND_DEMO.md)."""
from datetime import timedelta
from types import SimpleNamespace

from sqlalchemy import select

from app.chat import agent
from app.config import get_settings
from app.models import Farmer, Field, Resource, User
from app.timeutil import IST, now_utc
from scripts.seed import seed_db


def test_seed_is_idempotent_and_matches_fleet_counts(db):
    first = seed_db(db)
    second = seed_db(db)
    assert first == second
    assert first["services"] == 5
    assert first["villages"] == 6
    assert first["farmers"] == 6
    # Fleet: 8 tractors + 5 drills + 4 rotavators + 2 harvesters + 2 straw reapers + 3 sprayers + 2 pumps + 10 operators = 36
    assert first["resources"] == 36
    assert first["users"] == 13  # 1 owner + 1 manager + 1 staff + 10 operators


def test_full_demo_story_end_to_end(client, db, auth_as, monkeypatch):
    """Walks through all 5 demo steps from docs/09_TESTS_AND_DEMO.md."""
    seed_db(db)
    monkeypatch.setattr(get_settings(), "gemini_api_key", "demo-key")

    owner = db.scalar(select(User).where(User.firebase_uid == "demo-owner-uid"))
    mgr = db.scalar(select(User).where(User.firebase_uid == "demo-manager-uid"))
    staff = db.scalar(select(User).where(User.firebase_uid == "demo-staff-uid"))
    suresh = db.scalar(select(Farmer).where(Farmer.phone == "9000000002"))
    suresh_field = db.scalar(select(Field).where(Field.farmer_id == suresh.id))
    assert owner and mgr and staff and suresh and suresh_field

    # Use a Harvester (only 2 exist; mark Harvester 2 in maintenance so 1 harvester is free -> easy double-book demo!)
    h2 = db.scalar(select(Resource).where(Resource.name == "Harvester 2"))
    assert h2 is not None
    h2.status = "maintenance"
    db.flush()

    slot_start = (now_utc().astimezone(IST)).replace(hour=10, minute=0, second=0, microsecond=0)
    slot_iso = slot_start.isoformat()

    # 1. Farmer sends a Hindi message; booking confirmed via AI agent calling create_booking
    turns = iter([
        SimpleNamespace(
            id="demo-int-1",
            steps=[
                SimpleNamespace(
                    type="function_call",
                    id="demo-fc-1",
                    name="create_booking",
                    arguments={
                        "service": "harvester",
                        "field_id": suresh_field.id,
                        "start_at": slot_iso,
                        "confirmed": True,
                    },
                )
            ],
            output_text=None,
        ),
        SimpleNamespace(
            id="demo-int-2",
            steps=[],
            output_text="नमस्ते Suresh जी, आपकी कम्बाइन हार्वेस्टर बुकिंग पक्की हो गई है।",
        ),
    ])
    monkeypatch.setattr(agent, "call_gemini_interaction", lambda **kw: next(turns))

    sim = client.post(
        "/api/v1/chat/simulate",
        json={"phone": suresh.whatsapp_number, "text": "Haan, aaj subah 10 baje harvester book kar do"},
        headers=auth_as(mgr),
    )
    assert sim.status_code == 200
    booking_id = sim.json()["booking_id"]
    assert booking_id is not None

    # 2. Staff tries to double-book the only free harvester at the same time -> 409 + next_free
    ramlal = db.scalar(select(Farmer).where(Farmer.phone == "9000000001"))
    ramlal_field = db.scalar(select(Field).where(Field.farmer_id == ramlal.id))
    clash = client.post(
        "/api/v1/bookings",
        json={"farmer_id": ramlal.id, "field_id": ramlal_field.id, "service": "harvester", "start_at": slot_iso},
        headers=auth_as(staff),
    )
    assert clash.status_code == 409
    assert clash.json()["error"] == "slot_taken"
    assert clash.json()["next_free"] is not None

    # 3. Assigned operator completes job; farmer confirms
    sched = client.get(f"/api/v1/schedule?date={slot_start.date().isoformat()}", headers=auth_as(staff)).json()
    job_item = next(i for i in sched["items"] if i["booking_id"] == booking_id)
    op_res = db.scalar(
        select(Resource).where(Resource.type == "operator", Resource.name.in_(job_item["resources"]))
    )
    assert op_res and op_res.user
    op_headers = auth_as(op_res.user, provider="password", email_verified=False)

    assert client.post(f"/api/v1/jobs/{booking_id}/start", json={"meter_start": 360.0}, headers=op_headers).status_code == 200
    assert client.post(
        f"/api/v1/jobs/{booking_id}/complete",
        json={"meter_end": 362.5, "acres_done": 2.5, "stuck_minutes": 0},
        headers=op_headers,
    ).status_code == 200
    conf = client.post(
        f"/api/v1/jobs/{booking_id}/confirm",
        json={"farmer_name": "Suresh"},
        headers=op_headers,
    )
    assert conf.status_code == 200
    bill_id = conf.json()["bill_id"]
    assert conf.json()["total_paise"] == 500000  # 2.5 acres * Rs 2,000

    # 4. Bill appears; part payment Rs 2,000 -> Rs 3,000 due remains
    pay = client.post(
        "/api/v1/payments",
        json={"bill_id": bill_id, "amount_paise": 200000, "mode": "upi", "reference": "DEMO-UTR-1"},
        headers=auth_as(staff),
    )
    assert pay.status_code == 201
    assert pay.json()["bill_status"] == "part_paid"
    assert pay.json()["due_paise"] == 300000

    # 5. Owner dashboard: earning machines, idle machines, held deposits, and dues by village
    dash = client.get("/api/v1/dashboard?range=today", headers=auth_as(owner))
    assert dash.status_code == 200
    d = dash.json()
    assert d["income_paise"] == 770000          # 270000 (seeded) + 500000 (new harvester)
    assert d["held_deposits_paise"] == 100000   # seeded sprayer deposit
    assert any(m["name"] == "Harvester 1" and m["income_paise"] == 500000 and m["busy_percent"] > 0 for m in d["machines"])
    assert any(m["name"] == "Tractor 2" and m["income_paise"] == 0 and m["busy_percent"] == 0 for m in d["machines"])
    dues = {v["village"]: v["due_paise"] for v in d["dues_by_village"]}
    assert dues["Kheda"] == 300000
    assert dues["Sample Village"] == 170000
