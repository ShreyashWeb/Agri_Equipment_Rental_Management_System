"""Idempotent dummy seed data for Dharti Agri Rentals (demo & local development).

Usage (from backend/):
    python -m scripts.seed
"""
from datetime import timedelta
from decimal import Decimal

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.orm import Session

from app.db import get_sessionmaker
from app.models import (
    Bill,
    BillLine,
    Booking,
    BookingResource,
    DieselLog,
    DistrictUnit,
    Farmer,
    FarmerGroup,
    Field,
    GroupRate,
    InboxItem,
    JobRecord,
    Payment,
    Resource,
    Service,
    ToolRental,
    User,
    Village,
)
from app.timeutil import IST, now_utc


def _get_or_create_user(db: Session, *, uid: str, name: str, role: str, email: str | None = None) -> User:
    user = db.scalar(select(User).where(User.firebase_uid == uid))
    if user is None:
        user = User(firebase_uid=uid, name=name, role=role, email=email, active=True)
        db.add(user)
        db.flush()
    return user


def _get_or_create_resource(
    db: Session,
    *,
    type_: str,
    kind: str,
    name: str,
    engine_hours: Decimal = Decimal("0.0"),
    next_service_hours: Decimal | None = None,
    user_id: int | None = None,
) -> Resource:
    res = db.scalar(select(Resource).where(Resource.name == name))
    if res is None:
        res = Resource(
            type=type_,
            kind=kind,
            name=name,
            status="available",
            engine_hours=engine_hours,
            next_service_hours=next_service_hours,
            user_id=user_id,
        )
        db.add(res)
        db.flush()
    return res


def seed_db(db: Session) -> dict[str, int]:
    """Populate realistic dummy data idempotently. Safe to run multiple times."""
    # 1. District units (sample bigha factors; editable)
    for district, factor in [("Indore", Decimal("0.6250")), ("Dewas", Decimal("0.6250"))]:
        if db.get(DistrictUnit, district) is None:
            db.add(DistrictUnit(district=district, acres_per_bigha=factor))
    db.flush()

    # 2. Sample villages near Indore
    village_specs = [
        ("Sample Village", "Indore", Decimal("22.751200"), Decimal("75.901400"), 20),
        ("Kheda", "Indore", Decimal("22.780100"), Decimal("75.942000"), 30),
        ("Depalpur", "Indore", Decimal("22.851000"), Decimal("75.542000"), 40),
        ("Sanwer", "Indore", Decimal("22.971200"), Decimal("75.826100"), 35),
        ("Hatod", "Indore", Decimal("22.796000"), Decimal("75.735000"), 25),
        ("Rau Khedi", "Indore", Decimal("22.641000"), Decimal("75.812000"), 15),
    ]
    villages: dict[str, Village] = {}
    for name, dist, lat, lng, travel in village_specs:
        v = db.scalar(select(Village).where(Village.name == name, Village.district == dist))
        if v is None:
            v = Village(name=name, district=dist, lat=lat, lng=lng, travel_minutes=travel)
            db.add(v)
            db.flush()
        villages[name] = v

    # 3. Demo users (owner, manager, staff, 10 operators)
    _get_or_create_user(db, uid="demo-owner-uid", name="Mahesh Patel", role="owner", email="owner@dharti.example")
    mgr = _get_or_create_user(db, uid="demo-manager-uid", name="Asha Verma", role="manager", email="asha@dharti.example")
    staff = _get_or_create_user(db, uid="demo-staff-uid", name="Priya Sharma", role="staff", email="priya@dharti.example")

    op_names = [
        "Ramesh", "Suresh", "Mohan", "Gopal", "Kailash",
        "Dinesh", "Rajesh", "Harish", "Mukesh", "Vikram",
    ]
    op_users: list[User] = []
    for idx, op_name in enumerate(op_names, start=1):
        u = _get_or_create_user(db, uid=f"demo-op-{idx}", name=op_name, role="operator")
        op_users.append(u)
        _get_or_create_resource(db, type_="operator", kind="operator", name=op_name, user_id=u.id)

    # 4. Fleet: 8 tractors, 5 seed drills, 4 rotavators, 2 harvesters, 2 straw reapers, 3 sprayers, 2 water pumps
    tractors: list[Resource] = []
    for i in range(1, 9):
        t = _get_or_create_resource(
            db,
            type_="tractor",
            kind="tractor",
            name=f"Tractor {i}",
            engine_hours=Decimal(f"{180 + i * 35}.0"),
            next_service_hours=Decimal(f"{250 + i * 50}.0"),
        )
        tractors.append(t)

    drills = [
        _get_or_create_resource(db, type_="implement", kind="seed_drill", name=f"Seed Drill {i}")
        for i in range(1, 6)
    ]
    for i in range(1, 5):
        _get_or_create_resource(db, type_="implement", kind="rotavator", name=f"Rotavator {i}")
    for i in range(1, 3):
        _get_or_create_resource(
            db,
            type_="harvester",
            kind="harvester",
            name=f"Harvester {i}",
            engine_hours=Decimal(f"{320 + i * 40}.0"),
            next_service_hours=Decimal("500.0"),
        )
    for i in range(1, 3):
        _get_or_create_resource(db, type_="implement", kind="straw_reaper", name=f"Straw Reaper {i}")
    sprayers = [
        _get_or_create_resource(db, type_="tool", kind="sprayer", name=f"Sprayer {i}")
        for i in range(1, 4)
    ]
    for i in range(1, 3):
        _get_or_create_resource(db, type_="tool", kind="water_pump", name=f"Water Pump {i}")

    # 5. Farmer group & agreed rate
    group = db.scalar(select(FarmerGroup).where(FarmerGroup.name == "Kisan Samuh 1"))
    if group is None:
        group = FarmerGroup(name="Kisan Samuh 1", active=True)
        db.add(group)
        db.flush()
    if db.get(GroupRate, (group.id, "seed_drill")) is None:
        db.add(GroupRate(group_id=group.id, service="seed_drill", rate_paise=80000))
        db.flush()

    # 6. Dummy farmers & fields
    farmer_specs = [
        ("Ramlal", "9000000001", "919000000001", "Sample Village", None, "Home field", Decimal("3.00"), "acre", "soybean"),
        ("Suresh", "9000000002", "919000000002", "Kheda", group.id, "Canal field", Decimal("4.00"), "bigha", "wheat"),
        ("Babulal", "9000000003", "919000000003", "Depalpur", None, "North plot", Decimal("2.50"), "acre", "soybean"),
        ("Shankar", "9000000004", "919000000004", "Sanwer", None, "Well field", Decimal("5.00"), "acre", "wheat"),
        ("Kamlesh", "9000000005", "919000000005", "Hatod", group.id, "Road field", Decimal("2.00"), "acre", "gram"),
        ("Devi Singh", "9000000006", "919000000006", "Rau Khedi", None, "East field", Decimal("3.50"), "acre", "soybean"),
    ]
    farmers: dict[str, tuple[Farmer, Field]] = {}
    for name, phone, wa, vname, gid, flabel, area, unit, crop in farmer_specs:
        farmer = db.scalar(select(Farmer).where(Farmer.phone == phone))
        v = villages[vname]
        if farmer is None:
            farmer = Farmer(name=name, phone=phone, whatsapp_number=wa, village_id=v.id, group_id=gid)
            db.add(farmer)
            db.flush()
        field = db.scalar(select(Field).where(Field.farmer_id == farmer.id, Field.label == flabel))
        if field is None:
            area_acres = (area * Decimal("0.6250")).quantize(Decimal("0.01")) if unit == "bigha" else area
            field = Field(
                farmer_id=farmer.id,
                village_id=v.id,
                label=flabel,
                area_acres=area_acres,
                entered_area=area,
                entered_unit=unit,
                crop=crop,
            )
            db.add(field)
            db.flush()
        farmers[phone] = (farmer, field)

    # 7. Seed one completed job + part-paid bill + diesel + one held tool rental + one open inbox lead
    # (only if bookings table is currently empty, so re-running seed is 100% idempotent)
    if (db.scalar(select(func.count(Booking.id))) or 0) == 0:
        now_ist = now_utc().astimezone(IST)
        today_6am = now_ist.replace(hour=6, minute=0, second=0, microsecond=0)

        # Completed seed_drill job for Ramlal -> Bill Rs 2,700, paid Rs 1,000, due Rs 1,700
        ramlal, ramlal_field = farmers["9000000001"]
        op1_res = db.scalar(select(Resource).where(Resource.user_id == op_users[0].id))
        assert op1_res is not None
        b1 = Booking(
            farmer_id=ramlal.id,
            field_id=ramlal_field.id,
            service="seed_drill",
            channel="whatsapp",
            start_at=today_6am,
            end_at=today_6am + timedelta(hours=3),
            travel_minutes=20,
            acres_planned=ramlal_field.area_acres,
            rate_paise=90000,
            estimate_paise=270000,
            status="completed",
            created_by=staff.id,
        )
        db.add(b1)
        db.flush()
        period1 = Range(b1.start_at - timedelta(minutes=20), b1.end_at, bounds="[)")
        for r in (tractors[0], drills[0], op1_res):
            db.add(BookingResource(booking_id=b1.id, resource_id=r.id, period=period1, active=True))
        db.add(
            JobRecord(
                booking_id=b1.id,
                operator_user_id=op_users[0].id,
                meter_start=Decimal("215.0"),
                meter_end=Decimal("218.0"),
                acres_done=Decimal("3.00"),
                stuck_minutes=0,
                started_at=today_6am,
                completed_at=today_6am + timedelta(hours=3),
                confirmed_at=today_6am + timedelta(hours=3, minutes=5),
                confirmed_by_name="Ramlal",
            )
        )
        db.add(
            DieselLog(
                resource_id=tractors[0].id,
                booking_id=b1.id,
                litres=Decimal("14.00"),
                amount_paise=133000,
                by_user=op_users[0].id,
            )
        )
        bill1 = Bill(
            farmer_id=ramlal.id,
            booking_id=b1.id,
            total_paise=270000,
            paid_paise=100000,
            status="part_paid",
        )
        db.add(bill1)
        db.flush()
        db.add(
            BillLine(
                bill_id=bill1.id,
                text="Seed Drill, 3.00 acres",
                qty=Decimal("3.00"),
                unit="acre",
                rate_paise=90000,
                amount_paise=270000,
                sort=0,
            )
        )
        db.add(Payment(bill_id=bill1.id, amount_paise=100000, mode="cash", by_user=staff.id))

        # Active small tool rental with Rs 1,000 held deposit (separate from dues!)
        suresh, _ = farmers["9000000002"]
        b_tool = Booking(
            farmer_id=suresh.id,
            field_id=None,
            service="small_tool",
            channel="web",
            start_at=today_6am + timedelta(hours=2),
            end_at=today_6am + timedelta(days=2, hours=2),
            travel_minutes=0,
            days=2,
            tool_kind="sprayer",
            rate_paise=30000,
            estimate_paise=60000,
            status="in_progress",
            created_by=mgr.id,
        )
        db.add(b_tool)
        db.flush()
        db.add(
            BookingResource(
                booking_id=b_tool.id,
                resource_id=sprayers[0].id,
                period=Range(b_tool.start_at, b_tool.end_at, bounds="[)"),
                active=True,
            )
        )
        db.add(
            ToolRental(
                booking_id=b_tool.id,
                resource_id=sprayers[0].id,
                out_at=b_tool.start_at,
                due_at=b_tool.end_at,
                condition_out="Good",
                deposit_paise=100000,
                deposit_mode="cash",
                deposit_status="held",
                by_user_out=mgr.id,
            )
        )

        # Open inbox lead for staff
        db.add(
            InboxItem(
                kind="lead",
                phone="919000009999",
                text="Kal subah Kheda gaon me rotavator chahiye",
                status="open",
            )
        )
        db.flush()

    return {
        "villages": db.scalar(select(func.count(Village.id))) or 0,
        "users": db.scalar(select(func.count(User.id))) or 0,
        "resources": db.scalar(select(func.count(Resource.id))) or 0,
        "services": db.scalar(select(func.count(Service.code))) or 0,
        "farmers": db.scalar(select(func.count(Farmer.id))) or 0,
        "bookings": db.scalar(select(func.count(Booking.id))) or 0,
    }


def main() -> int:
    SessionLocal = get_sessionmaker()
    with SessionLocal() as db:
        counts = seed_db(db)
        db.commit()
    print("Seeded successfully:", counts)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
