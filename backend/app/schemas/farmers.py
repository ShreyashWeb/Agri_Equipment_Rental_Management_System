"""Schemas for farmers and fields."""
from typing import Literal

from pydantic import BaseModel, Field as PydField

from app.timeutil import IstDatetime


class FieldCreate(BaseModel):
    farmer_id: int
    village_id: int
    label: str = PydField(min_length=1, max_length=120)
    area: float = PydField(gt=0)
    unit: Literal["acre", "bigha"]
    crop: str | None = None


class FieldOut(BaseModel):
    id: int
    farmer_id: int
    village_id: int
    label: str
    area_acres: float
    entered_area: float
    entered_unit: str
    crop: str | None = None


class FieldBriefOut(BaseModel):
    id: int
    village_id: int
    label: str
    area_acres: float
    entered_area: float
    entered_unit: str
    crop: str | None = None


class FarmerCreate(BaseModel):
    name: str = PydField(min_length=1, max_length=120)
    phone: str = PydField(pattern=r"^[0-9]{10}$")
    village_id: int
    whatsapp_number: str | None = PydField(default=None, pattern=r"^[0-9]{11,15}$")
    group_id: int | None = None


class FarmerOut(BaseModel):
    id: int
    name: str
    phone: str
    whatsapp_number: str | None = None
    village_id: int
    village: str
    group_id: int | None = None
    fields: list[FieldBriefOut] = []


class FarmerBookingBrief(BaseModel):
    id: int
    service: str
    start_at: IstDatetime
    end_at: IstDatetime
    status: str
    estimate_paise: int


class FarmerBillBrief(BaseModel):
    id: int
    booking_id: int
    total_paise: int
    paid_paise: int
    due_paise: int
    status: str


class FarmerDetailOut(FarmerOut):
    bookings: list[FarmerBookingBrief] = []
    bills: list[FarmerBillBrief] = []
    total_due_paise: int = 0
