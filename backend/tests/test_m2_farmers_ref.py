"""M2: reference dropdowns, farmers search/create/detail, and bigha-to-acre field conversion."""
from decimal import Decimal

from app.models import DistrictUnit, Village
from tests.factories import make_resource, make_user, make_village


def test_reference_dropdowns_accessible_to_any_signed_in_user(client, db, auth_as):
    op = make_user(db, role="operator")
    make_village(db)
    make_resource(db, "tractor")
    headers = auth_as(op, provider="password", email_verified=False)

    v = client.get("/api/v1/villages", headers=headers)
    assert v.status_code == 200
    assert len(v.json()) >= 1
    assert v.json()[0]["acres_per_bigha"] == 0.625

    r = client.get("/api/v1/resources", headers=headers)
    assert r.status_code == 200
    assert any(item["type"] == "tractor" for item in r.json())

    s = client.get("/api/v1/services", headers=headers)
    assert s.status_code == 200
    codes = {item["code"] for item in s.json()}
    assert codes == {"rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool"}


def test_farmer_crud_search_history_and_roles(client, db, auth_as):
    village = make_village(db)
    staff = make_user(db, role="staff")
    owner = make_user(db, role="owner")
    op = make_user(db, role="operator")

    # Staff creates farmer
    r = client.post(
        "/api/v1/farmers",
        json={"name": "Ramlal", "phone": "9000000011", "village_id": village.id, "whatsapp_number": "919000000011"},
        headers=auth_as(staff),
    )
    assert r.status_code == 201
    farmer_id = r.json()["id"]
    assert r.json()["village"] == village.name

    # Duplicate phone -> 409
    dup = client.post(
        "/api/v1/farmers",
        json={"name": "Duplicate", "phone": "9000000011", "village_id": village.id},
        headers=auth_as(staff),
    )
    assert dup.status_code == 409

    # Owner can view farmers and farmer detail, but cannot create
    assert client.get("/api/v1/farmers?q=ram", headers=auth_as(owner)).status_code == 200
    detail = client.get(f"/api/v1/farmers/{farmer_id}", headers=auth_as(owner))
    assert detail.status_code == 200
    assert detail.json()["total_due_paise"] == 0

    assert client.post(
        "/api/v1/farmers",
        json={"name": "Blocked", "phone": "9000000012", "village_id": village.id},
        headers=auth_as(owner),
    ).status_code == 403

    # Operator cannot view farmers
    assert client.get("/api/v1/farmers", headers=auth_as(op)).status_code == 403


def test_field_bigha_conversion_uses_district_factor(client, db, auth_as):
    if db.get(DistrictUnit, "Dewas") is None:
        db.add(DistrictUnit(district="Dewas", acres_per_bigha=Decimal("0.6250")))
        db.flush()
    village = Village(name="Tonk Khurd", district="Dewas", lat=Decimal("22.90"), lng=Decimal("76.10"))
    db.add(village)
    db.flush()

    staff = make_user(db, role="staff")
    headers = auth_as(staff)
    farmer_id = client.post(
        "/api/v1/farmers",
        json={"name": "Mohan", "phone": "9000000022", "village_id": village.id},
        headers=headers,
    ).json()["id"]

    # 4 bigha * 0.625 = 2.50 acres
    f = client.post(
        "/api/v1/fields",
        json={"farmer_id": farmer_id, "village_id": village.id, "label": "Canal field",
              "area": 4.0, "unit": "bigha", "crop": "wheat"},
        headers=headers,
    )
    assert f.status_code == 201
    body = f.json()
    assert body["area_acres"] == 2.5
    assert body["entered_area"] == 4.0
    assert body["entered_unit"] == "bigha"
