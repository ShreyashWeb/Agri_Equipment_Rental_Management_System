"""Best-Fit Fleet Allocation algorithm tests: service headroom, load balancing, same-village clustering, GPS proximity."""
from decimal import Decimal

from app.timeutil import now_utc
from tests.factories import make_farmer_with_field, make_resource, make_user


def test_best_fit_prefers_healthy_tractor_over_service_overdue_tractor(client, db, auth_as):
    t_overdue = make_resource(db, "tractor")
    t_overdue.engine_hours = Decimal("505.0")
    t_overdue.next_service_hours = Decimal("500.0")  # overdue!

    t_healthy = make_resource(db, "tractor")
    t_healthy.engine_hours = Decimal("200.0")
    t_healthy.next_service_hours = Decimal("500.0")  # 300h headroom

    make_resource(db, "implement", "seed_drill")
    make_resource(db, "operator")

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    db.flush()

    res = client.post(
        "/api/v1/bookings",
        json={
            "farmer_id": farmer.id,
            "field_id": field.id,
            "service": "seed_drill",
            "start_at": "2027-06-20T06:00:00+05:30",
        },
        headers=auth_as(staff),
    )
    assert res.status_code == 201
    assert t_healthy.name in res.json()["resources"]
    assert t_overdue.name not in res.json()["resources"]


def test_best_fit_load_balances_across_tractors_and_clusters_same_village(client, db, auth_as):
    t1 = make_resource(db, "tractor")
    t2 = make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    make_resource(db, "implement", "seed_drill")
    make_resource(db, "operator")
    make_resource(db, "operator")

    f1, field1 = make_farmer_with_field(db)  # Village A
    f2, field2 = make_farmer_with_field(db)  # Village B (different village)
    f1.village.travel_minutes = 0
    f2.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    headers = auth_as(staff)
    db.flush()

    # Job 1 at 06:00-09:00 in Village A -> picks t1
    r1 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f1.id, "field_id": field1.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=headers,
    )
    assert r1.status_code == 201
    assert t1.name in r1.json()["resources"]

    # Job 2 at 10:00-13:00 in DIFFERENT Village B -> load-balances to idle t2!
    r2 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f2.id, "field_id": field2.id, "service": "seed_drill",
              "start_at": "2027-06-20T10:00:00+05:30"},
        headers=headers,
    )
    assert r2.status_code == 201
    assert t2.name in r2.json()["resources"]

    # Job 3 at 09:30-12:30 in SAME Village A (30 min after t1 finishes there!) -> clusters back to t1!
    r3 = client.post(
        "/api/v1/bookings",
        json={"farmer_id": f1.id, "field_id": field1.id, "service": "seed_drill",
              "start_at": "2027-06-20T09:30:00+05:30"},
        headers=headers,
    )
    assert r3.status_code == 201
    assert t1.name in r3.json()["resources"]


def test_best_fit_prefers_nearby_operator_by_gps(client, db, auth_as):
    make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    op_far = make_resource(db, "operator")
    op_near = make_resource(db, "operator")

    farmer, field = make_farmer_with_field(db)  # lat=22.75, lng=75.90
    farmer.village.travel_minutes = 0

    now = now_utc()
    op_far.last_lat = Decimal("22.950000")
    op_far.last_lng = Decimal("76.100000")
    op_far.last_location_at = now

    op_near.last_lat = Decimal("22.750500")
    op_near.last_lng = Decimal("75.900500")
    op_near.last_location_at = now

    staff = make_user(db, role="staff")
    db.flush()

    res = client.post(
        "/api/v1/bookings",
        json={"farmer_id": farmer.id, "field_id": field.id, "service": "seed_drill",
              "start_at": "2027-06-20T06:00:00+05:30"},
        headers=auth_as(staff),
    )
    assert res.status_code == 201
    assert op_near.name in res.json()["resources"]
