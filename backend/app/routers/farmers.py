"""Farmers and fields routes: GET/POST /farmers, GET /farmers/{id}, POST /fields."""
from decimal import Decimal, ROUND_HALF_UP
from typing import Literal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field as PydField
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.auth.deps import require
from app.db import get_db
from app.errors import ApiError
from app.models.activity import InboxItem
from app.models.booking import Booking
from app.models.core import DistrictUnit, Farmer, FarmerGroup, Field, User, Village
from app.models.money import Bill
from app.schemas.farmers import (
    FarmerBillBrief,
    FarmerBookingBrief,
    FarmerCreate,
    FarmerDetailOut,
    FarmerOut,
    FieldBriefOut,
    FieldCreate,
    FieldOut,
)

router = APIRouter(tags=["farmers"])


def _field_brief(f: Field) -> FieldBriefOut:
    return FieldBriefOut(
        id=f.id,
        village_id=f.village_id,
        label=f.label,
        area_acres=float(f.area_acres),
        entered_area=float(f.entered_area),
        entered_unit=f.entered_unit,
        crop=f.crop,
    )


def _farmer_out(farmer: Farmer) -> FarmerOut:
    return FarmerOut(
        id=farmer.id,
        name=farmer.name,
        phone=farmer.phone,
        whatsapp_number=farmer.whatsapp_number,
        village_id=farmer.village_id,
        village=farmer.village.name,
        group_id=farmer.group_id,
        fields=[_field_brief(f) for f in sorted(farmer.fields, key=lambda x: x.id)],
    )


@router.get("/farmers", response_model=list[FarmerOut])
def search_farmers(
    q: str | None = Query(default=None),
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> list[FarmerOut]:
    stmt = (
        select(Farmer)
        .options(selectinload(Farmer.village), selectinload(Farmer.fields))
        .order_by(Farmer.name, Farmer.id)
    )
    if q and q.strip():
        like = f"%{q.strip()}%"
        stmt = stmt.where(or_(Farmer.name.ilike(like), Farmer.phone.ilike(like)))
    farmers = db.scalars(stmt.limit(100)).all()
    return [_farmer_out(f) for f in farmers]


@router.post("/farmers", response_model=FarmerOut, status_code=201)
def create_farmer(
    body: FarmerCreate,
    _: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> FarmerOut:
    village = db.get(Village, body.village_id)
    if village is None:
        raise ApiError(404, "not_found", "Village not found")
    if body.group_id is not None and db.get(FarmerGroup, body.group_id) is None:
        raise ApiError(404, "not_found", "Farmer group not found")

    farmer = Farmer(
        name=body.name.strip(),
        phone=body.phone,
        whatsapp_number=body.whatsapp_number,
        village_id=body.village_id,
        group_id=body.group_id,
    )
    db.add(farmer)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "conflict", "A farmer with this phone or WhatsApp number already exists")

    db.refresh(farmer)
    farmer.village = village
    farmer.fields = []
    return _farmer_out(farmer)


@router.get("/farmers/{farmer_id}", response_model=FarmerDetailOut)
def get_farmer(
    farmer_id: int,
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> FarmerDetailOut:
    farmer = db.scalar(
        select(Farmer)
        .options(selectinload(Farmer.village), selectinload(Farmer.fields))
        .where(Farmer.id == farmer_id)
    )
    if farmer is None:
        raise ApiError(404, "not_found", "Farmer not found")

    bookings = db.scalars(
        select(Booking).where(Booking.farmer_id == farmer_id).order_by(Booking.start_at.desc())
    ).all()
    bills = db.scalars(
        select(Bill).where(Bill.farmer_id == farmer_id).order_by(Bill.created_at.desc())
    ).all()

    base = _farmer_out(farmer)
    return FarmerDetailOut(
        **base.model_dump(),
        bookings=[
            FarmerBookingBrief(
                id=b.id,
                service=b.service,
                start_at=b.start_at,
                end_at=b.end_at,
                status=b.status,
                estimate_paise=b.estimate_paise,
            )
            for b in bookings
        ],
        bills=[
            FarmerBillBrief(
                id=bill.id,
                booking_id=bill.booking_id,
                total_paise=bill.total_paise,
                paid_paise=bill.paid_paise,
                due_paise=bill.due_paise,
                status=bill.status,
            )
            for bill in bills
        ],
        total_due_paise=sum(b.due_paise for b in bills),
    )


@router.post("/fields", response_model=FieldOut, status_code=201)
def create_field(
    body: FieldCreate,
    _: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> FieldOut:
    if db.get(Farmer, body.farmer_id) is None:
        raise ApiError(404, "not_found", "Farmer not found")
    village = db.get(Village, body.village_id)
    if village is None:
        raise ApiError(404, "not_found", "Village not found")

    entered = Decimal(str(body.area)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if body.unit == "bigha":
        unit_row = db.get(DistrictUnit, village.district)
        if unit_row is None:
            raise ApiError(400, "bad_request", f"No bigha conversion factor for district {village.district}")
        area_acres = (Decimal(str(body.area)) * unit_row.acres_per_bigha).quantize(
            Decimal("0.01"), rounding=ROUND_HALF_UP
        )
    else:
        area_acres = entered

    if area_acres <= 0:
        raise ApiError(400, "bad_request", "Field area must be positive")

    field = Field(
        farmer_id=body.farmer_id,
        village_id=body.village_id,
        label=body.label.strip(),
        area_acres=area_acres,
        entered_area=entered,
        entered_unit=body.unit,
        crop=body.crop.strip() if body.crop else None,
    )
    db.add(field)
    db.commit()
    db.refresh(field)
    return FieldOut(
        id=field.id,
        farmer_id=field.farmer_id,
        village_id=field.village_id,
        label=field.label,
        area_acres=float(field.area_acres),
        entered_area=float(field.entered_area),
        entered_unit=field.entered_unit,
        crop=field.crop,
    )


class PublicFarmerRegisterIn(BaseModel):
    name: str = PydField(min_length=2, max_length=100)
    phone: str = PydField(pattern=r"^[0-9]{10}$")
    village_id: int
    field_label: str = PydField(default="Home field", min_length=1, max_length=80)
    area: float = PydField(gt=0, le=500)
    unit: Literal["acre", "bigha"] = "acre"
    crop: str | None = PydField(default=None, max_length=60)


@router.get("/public/villages")
def list_public_villages(db: Session = Depends(get_db)) -> list[dict]:
    """Public read-only village list for the no-login /register-farmer form."""
    villages = db.scalars(select(Village).order_by(Village.name.asc())).all()
    units = {u.district: float(u.acres_per_bigha) for u in db.scalars(select(DistrictUnit)).all()}
    return [
        {
            "id": v.id,
            "name": v.name,
            "district": v.district,
            "acres_per_bigha": units.get(v.district, 0.625),
        }
        for v in villages
    ]


@router.post("/public/register-farmer", status_code=201)
def public_register_farmer(
    body: PublicFarmerRegisterIn,
    db: Session = Depends(get_db),
) -> dict:
    """Public no-login farmer self-registration: saves farmer + first field and enables WhatsApp booking."""
    village = db.get(Village, body.village_id)
    if village is None:
        raise ApiError(404, "not_found", "Village not found")

    entered = Decimal(str(body.area)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    if body.unit == "bigha":
        unit_row = db.get(DistrictUnit, village.district)
        factor = unit_row.acres_per_bigha if unit_row is not None else Decimal("0.625")
        area_acres = (Decimal(str(body.area)) * factor).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    else:
        area_acres = entered

    if area_acres <= 0:
        raise ApiError(400, "bad_request", "Field area must be positive")

    wa_number = f"91{body.phone}"
    farmer = Farmer(
        name=body.name.strip(),
        phone=body.phone,
        whatsapp_number=wa_number,
        village_id=village.id,
    )
    db.add(farmer)
    try:
        db.flush()
    except IntegrityError:
        db.rollback()
        raise ApiError(409, "conflict", "This mobile number is already registered with Dharti")

    field = Field(
        farmer_id=farmer.id,
        village_id=village.id,
        label=body.field_label.strip(),
        area_acres=area_acres,
        entered_area=entered,
        entered_unit=body.unit,
        crop=body.crop.strip() if body.crop else None,
    )
    db.add(field)
    db.add(
        InboxItem(
            kind="lead",
            farmer_id=farmer.id,
            phone=farmer.phone,
            text=(
                f"Self-registered farmer: {farmer.name} ({village.name}) — "
                f"{field.label} ({float(area_acres)} acres, {field.crop or 'crop not set'})"
            ),
            status="done",
        )
    )
    db.commit()
    return {
        "id": farmer.id,
        "name": farmer.name,
        "phone": farmer.phone,
        "whatsapp_number": farmer.whatsapp_number,
        "village": village.name,
        "field_label": field.label,
        "area_acres": float(area_acres),
        "whatsapp_ready": True,
    }
