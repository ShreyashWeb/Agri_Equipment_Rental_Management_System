"""Small builders for test data (dummy data only)."""
from datetime import datetime, timedelta
from decimal import Decimal
from itertools import count

from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.orm import Session

from app.models import Booking, BookingResource, DistrictUnit, Farmer, Field, Resource, User, Village
from app.timeutil import IST

_seq = count(1)


def ist(y: int, m: int, d: int, h: int, mi: int = 0) -> datetime:
    return datetime(y, m, d, h, mi, tzinfo=IST)


def make_user(db: Session, role: str = "staff", **kw) -> User:
    n = next(_seq)
    user = User(firebase_uid=kw.pop("firebase_uid", f"uid-{n}"), name=kw.pop("name", f"User {n}"), role=role, **kw)
    db.add(user)
    db.flush()
    return user


def make_village(db: Session) -> Village:
    n = next(_seq)
    if db.get(DistrictUnit, "Indore") is None:
        db.add(DistrictUnit(district="Indore", acres_per_bigha=Decimal("0.6250")))
        db.flush()
    village = Village(name=f"Sample Village {n}", district="Indore", lat=Decimal("22.75"), lng=Decimal("75.90"))
    db.add(village)
    db.flush()
    return village


def make_farmer_with_field(db: Session) -> tuple[Farmer, Field]:
    n = next(_seq)
    village = make_village(db)
    farmer = Farmer(name=f"Farmer {n}", phone=f"9{n:09d}", village_id=village.id)
    db.add(farmer)
    db.flush()
    field = Field(farmer_id=farmer.id, village_id=village.id, label="Home field",
                  area_acres=Decimal("3.00"), entered_area=Decimal("3.00"), entered_unit="acre")
    db.add(field)
    db.flush()
    return farmer, field


def make_resource(db: Session, type_: str = "tractor", kind: str | None = None) -> Resource:
    n = next(_seq)
    user_id = make_user(db, role="operator").id if type_ == "operator" else None
    res = Resource(type=type_, kind=kind or type_, name=f"{(kind or type_).title()} {n}", user_id=user_id)
    db.add(res)
    db.flush()
    return res


def make_booking(db: Session, start: datetime, end: datetime, service: str = "seed_drill") -> Booking:
    farmer, field = make_farmer_with_field(db)
    booking = Booking(farmer_id=farmer.id, field_id=field.id, service=service, start_at=start, end_at=end,
                      rate_paise=90000, estimate_paise=270000)
    db.add(booking)
    db.flush()
    return booking


def reserve(db: Session, booking: Booking, resource: Resource, travel_minutes: int = 0,
            active: bool = True) -> BookingResource:
    start = booking.start_at - timedelta(minutes=travel_minutes)
    row = BookingResource(booking_id=booking.id, resource_id=resource.id,
                          period=Range(start, booking.end_at, bounds="[)"), active=active)
    db.add(row)
    db.flush()
    return row
