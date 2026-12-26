"""M2: availability, bookings, travel-time clash, 2-thread race, group rate, harvester suggestion, schedule."""
import threading
from decimal import Decimal

import pytest
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models import AuditLog, FarmerGroup, GroupRate, Notification
from app.services.bookings import create_booking
from tests.factories import ist, make_farmer_with_field, make_resource, make_user


def _seed_fleet(db: Session):
    tractor = make_resource(db, "tractor")
    drill = make_resource(db, "implement", "seed_drill")
    rotavator = make_resource(db, "implement", "rotavator")
    harvester = make_resource(db, "harvester")
    reaper = make_resource(db, "implement", "straw_reaper")
    sprayer = make_resource(db, "tool", "sprayer")
    operator = make_resource(db, "operator")
    return {
        "tractor": tractor, "drill": drill, "rotavator": rotavator,
        "harvester": harvester, "reaper": reaper, "sprayer": sprayer, "operator": operator,
    }


def test_seed_drill_booking_and_availability_and_hindi_notification(client, db, auth_as):
    _seed_fleet(db)
    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 20
    db.flush()

    staff = make_user(db, role="staff")
    headers = auth_as(staff)

    avail = client.get(
        f"/api/v1/availability?service=seed_drill&date=2027-06-20&village_id={farmer.village_id}&field_id={field.id}",
        headers=headers,
    )
    assert avail.status_code == 200
    assert avail.json()["travel_minutes"] == 20
    assert avail.json()["duration_minutes"] == 180
    assert len(avail.json()["slots"]) > 0

    res = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=headers,
    )
    assert res.status_code == 201
    body = res.json()
    assert body["status"] == "confirmed"
    assert body["estimate_paise"] == 270000  # 3 acres * Rs 900
    assert len(body["resources"]) == 3
    assert body["suggestion"] is None
    assert "बुकिंग" in body["hindi_message"]

    notif = db.scalar(select(Notification).where(Notification.booking_id == body["id"]))
    assert notif is not None and notif.status == "queued"


def test_group_rate_overrides_standard_rate(client, db, auth_as):
    _seed_fleet(db)
    group = FarmerGroup(name="Kisan Samuh 1")
    db.add(group)
    db.flush()
    db.add(GroupRate(group_id=group.id, service="seed_drill", rate_paise=80000))  # Rs 800 instead of 900
    farmer, field = make_farmer_with_field(db)
    farmer.group_id = group.id
    farmer.village.travel_minutes = 10
    db.flush()

    staff = make_user(db, role="staff")
    res = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=auth_as(staff),
    )
    assert res.status_code == 201
    assert res.json()["estimate_paise"] == 240000  # 3 acres * Rs 800


def test_rotavator_and_small_tool_bookings(client, db, auth_as):
    _seed_fleet(db)
    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 15
    db.flush()
    staff = make_user(db, role="staff")
    headers = auth_as(staff)

    rot = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "rotavator",
              "hours": 2.5, "start_at": "2027-06-20T06:00:00+05:30"},
        headers=headers,
    )
    assert rot.status_code == 201
    assert rot.json()["estimate_paise"] == 250000  # 2.5h * Rs 1000

    tool = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "service": "small_tool", "tool_kind": "sprayer",
              "days": 2, "start_at": "2027-06-20T08:00:00+05:30"},
        headers=headers,
    )
    assert tool.status_code == 201
    assert tool.json()["estimate_paise"] == 60000  # 2 days * Rs 300
    assert tool.json()["travel_minutes"] == 0


def test_harvester_booking_suggests_straw_reaper(client, db, auth_as):
    _seed_fleet(db)
    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 15
    db.flush()
    staff = make_user(db, role="staff")

    res = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "harvester",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=auth_as(staff),
    )
    assert res.status_code == 201
    body = res.json()
    assert body["estimate_paise"] == 600000  # 3 acres * Rs 2000
    assert body["suggestion"] is not None
    assert body["suggestion"]["service"] == "straw_reaper"
    assert body["suggestion"]["next_free"].endswith("+05:30")


def test_travel_time_causes_clash_and_returns_next_free(client, db, auth_as):
    _seed_fleet(db)
    f1, field1 = make_farmer_with_field(db)
    f2, field2 = make_farmer_with_field(db)
    f1.village.travel_minutes = 10
    f2.village.travel_minutes = 30
    db.flush()

    staff = make_user(db, role="staff")
    headers = auth_as(staff)

    # First booking: 06:00 - 09:00
    r1 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f1.id, "field_id": field1.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=headers,
    )
    assert r1.status_code == 201

    # Second booking at 09:15 with 30 min travel -> starts reserving at 08:45 -> clashes!
    r2 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f2.id, "field_id": field2.id, "service": "seed_drill",
              "start_at": "2027-06-20T09:15:00+05:30"},
        headers=headers,
    )
    assert r2.status_code == 409
    err = r2.json()
    assert err["error"] == "slot_taken"
    assert err["next_free"] == "2027-06-20T09:30:00+05:30"


def test_patch_cancel_priority_reschedule_and_audit(client, db, auth_as):
    _seed_fleet(db)
    f1, field1 = make_farmer_with_field(db)
    f2, field2 = make_farmer_with_field(db)
    f1.village.travel_minutes = 0
    f2.village.travel_minutes = 0
    db.flush()

    staff = make_user(db, role="staff")
    mgr = make_user(db, role="manager")

    b_id = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f1.id, "field_id": field1.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=auth_as(staff),
    ).json()["id"]

    # Staff cannot patch bookings
    assert client.patch(
        f"/api/v1/bookings/{b_id}",
        json={"priority": 1, "priority_reason": "Urgent"},
        headers=auth_as(staff),
    ).status_code == 403

    # Manager: priority without reason -> 400
    assert client.patch(
        f"/api/v1/bookings/{b_id}",
        json={"priority": 2},
        headers=auth_as(mgr),
    ).status_code == 400

    # Manager: priority with reason -> 200
    p = client.patch(
        f"/api/v1/bookings/{b_id}",
        json={"priority": 2, "priority_reason": "Rain expected"},
        headers=auth_as(mgr),
    )
    assert p.status_code == 200 and p.json()["priority"] == 2

    # Manager: reschedule -> 200
    rs = client.patch(
        f"/api/v1/bookings/{b_id}",
        json={"start_at": "2027-06-20T10:00:00+05:30"},
        headers=auth_as(mgr),
    )
    assert rs.status_code == 200
    assert rs.json()["start_at"] == "2027-06-20T10:00:00+05:30"

    # Manager: cancel without reason -> 400; with reason -> 200 and frees slot!
    assert client.patch(
        f"/api/v1/bookings/{b_id}", json={"status": "cancelled"}, headers=auth_as(mgr)
    ).status_code == 400
    c = client.patch(
        f"/api/v1/bookings/{b_id}",
        json={"status": "cancelled", "cancel_reason": "Farmer postponed"},
        headers=auth_as(mgr),
    )
    assert c.status_code == 200 and c.json()["status"] == "cancelled"

    # Now f2 can book the freed 10:00 slot
    r2 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f2.id, "field_id": field2.id, "service": "seed_drill",
              "start_at": "2027-06-20T10:00:00+05:30"},
        headers=auth_as(staff),
    )
    assert r2.status_code == 201

    logs = list(db.scalars(select(AuditLog).where(AuditLog.entity == "booking", AuditLog.entity_id == b_id)))
    assert len(logs) == 3


def test_schedule_filters_operator_to_own_jobs_and_shows_waiting_queue(client, db, auth_as):
    # Two tractors, two drills, two operators
    make_resource(db, "tractor")
    make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    make_resource(db, "implement", "seed_drill")
    op1_res = make_resource(db, "operator")
    op2_res = make_resource(db, "operator")
    op1_user = op1_res.user
    op2_user = op2_res.user

    f1, field1 = make_farmer_with_field(db)
    f2, field2 = make_farmer_with_field(db)
    f1.village.travel_minutes = 0
    f2.village.travel_minutes = 0
    db.flush()

    staff = make_user(db, role="staff")
    headers_staff = auth_as(staff)

    # Book two concurrent jobs -> op1 gets job 1, op2 gets job 2
    b1 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f1.id, "field_id": field1.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=headers_staff,
    ).json()
    b2 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f2.id, "field_id": field2.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=headers_staff,
    ).json()
    # And one wait-list booking
    w = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f2.id, "field_id": field2.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30", "wait_list": True},
        headers=headers_staff,
    ).json()
    assert w["status"] == "pending"

    # Staff sees both items and the waiting queue
    sched_staff = client.get("/api/v1/schedule?date=2027-06-20", headers=headers_staff).json()
    assert {i["booking_id"] for i in sched_staff["items"]} == {b1["id"], b2["id"]}
    assert [q["booking_id"] for q in sched_staff["waiting_queue"]] == [w["id"]]

    # Operator 1 sees ONLY b1 and empty waiting_queue
    sched_op1 = client.get(
        "/api/v1/schedule?date=2027-06-20",
        headers=auth_as(op1_user, provider="password", email_verified=False),
    ).json()
    assert [i["booking_id"] for i in sched_op1["items"]] == [b1["id"]]
    assert sched_op1["waiting_queue"] == []

    # Operator 2 sees ONLY b2
    sched_op2 = client.get(
        "/api/v1/schedule?date=2027-06-20",
        headers=auth_as(op2_user, provider="password", email_verified=False),
    ).json()
    assert [i["booking_id"] for i in sched_op2["items"]] == [b2["id"]]


@pytest.fixture
def committed_race_setup(engine):
    with Session(engine) as s:
        _seed_fleet(s)
        f1, field1 = make_farmer_with_field(s)
        f2, field2 = make_farmer_with_field(s)
        f1.village.travel_minutes = 0
        f2.village.travel_minutes = 0
        staff = make_user(s, role="staff")
        s.commit()
        ids = (f1.id, field1.id, f2.id, field2.id, staff.id)
    yield ids
    with engine.begin() as conn:
        conn.execute(text(
            "TRUNCATE notifications, booking_resources, bookings, fields, farmers, villages, "
            "district_units, resources, users RESTART IDENTITY CASCADE"
        ))


def test_two_simultaneous_bookings_for_one_tractor_exactly_one_succeeds(engine, committed_race_setup):
    f1_id, field1_id, f2_id, field2_id, staff_id = committed_race_setup
    barrier = threading.Barrier(2)
    outcomes: list[tuple[int, str]] = []

    def worker(farmer_id: int, field_id: int):
        with Session(engine) as s:
            barrier.wait()
            try:
                res = create_booking(
                    s,
                    farmer_id=farmer_id,
                    field_id=field_id,
                    service_code="seed_drill",
                    start_at=ist(2027, 6, 22, 6),
                    actor_user_id=staff_id,
                )
                outcomes.append((201, res["status"]))
            except ApiError as exc:
                outcomes.append((exc.status, exc.error))

    t1 = threading.Thread(target=worker, args=(f1_id, field1_id))
    t2 = threading.Thread(target=worker, args=(f2_id, field2_id))
    t1.start()
    t2.start()
    t1.join(timeout=20)
    t2.join(timeout=20)
    assert sorted(outcomes) == [(201, "confirmed"), (409, "slot_taken")]
