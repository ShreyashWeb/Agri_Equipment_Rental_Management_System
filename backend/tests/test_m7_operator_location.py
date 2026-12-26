"""Operator GPS location check-in (pre-start and at-start) + Owner Dashboard visibility."""
from tests.factories import make_farmer_with_field, make_resource, make_user


def test_operator_location_pre_start_and_at_start_visible_on_owner_dashboard(client, db, auth_as):
    make_resource(db, "tractor")
    make_resource(db, "implement", "seed_drill")
    op1_res = make_resource(db, "operator")
    op2_res = make_resource(db, "operator")
    op1_user = op1_res.user
    op2_user = op2_res.user

    farmer, field = make_farmer_with_field(db)
    farmer.village.travel_minutes = 0
    staff = make_user(db, role="staff")
    owner = make_user(db, role="owner")
    db.flush()

    b_id = client.post(
        "/api/v1/bookings",
        json={
            "farmer_id": farmer.id,
            "field_id": field.id,
            "service": "seed_drill",
            "start_at": "2027-06-20T06:00:00+05:30",
        },
        headers=auth_as(staff),
    ).json()["id"]

    # Another operator cannot share location for this job -> 403
    assert client.post(
        f"/api/v1/jobs/{b_id}/location",
        json={"lat": 22.7512, "lng": 75.9014, "stage": "arriving"},
        headers=auth_as(op2_user, provider="password", email_verified=False),
    ).status_code == 403

    op1_headers = auth_as(op1_user, provider="password", email_verified=False)

    # Invalid coordinates -> 422
    assert client.post(
        f"/api/v1/jobs/{b_id}/location",
        json={"lat": 120.0, "lng": 75.9, "stage": "arriving"},
        headers=op1_headers,
    ).status_code == 422

    # 1. Operator shares location just before starting ("arriving")
    loc = client.post(
        f"/api/v1/jobs/{b_id}/location",
        json={"lat": 22.7505, "lng": 75.9005, "stage": "arriving"},
        headers=op1_headers,
    )
    assert loc.status_code == 200
    body = loc.json()
    assert body["stage"] == "arriving"
    assert body["distance_km"] is not None and body["distance_km"] < 1.0
    assert body["captured_at"].endswith("+05:30")
    assert "google.com/maps" in body["map_url"]

    # Owner dashboard immediately shows the arriving location
    dash1 = client.get("/api/v1/dashboard?range=today", headers=auth_as(owner)).json()
    assert len(dash1["operator_locations"]) == 1
    assert dash1["operator_locations"][0]["operator_name"] == op1_res.name
    assert dash1["operator_locations"][0]["stage"] == "arriving"
    assert dash1["operator_locations"][0]["booking_id"] == b_id

    # 2. Operator starts the job with GPS coordinates -> updates stage to "at_start"
    st = client.post(
        f"/api/v1/jobs/{b_id}/start",
        json={"meter_start": 220.0, "lat": 22.7510, "lng": 75.9010},
        headers=auth_as(op1_user, provider="password", email_verified=False),
    )
    assert st.status_code == 200
    assert st.json()["start_lat"] == 22.751
    assert st.json()["start_lng"] == 75.901

    dash2 = client.get("/api/v1/dashboard?range=today", headers=auth_as(owner)).json()
    assert dash2["operator_locations"][0]["stage"] == "at_start"
    assert dash2["operator_locations"][0]["lat"] == 22.751
