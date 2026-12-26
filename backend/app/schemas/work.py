"""Schemas for uploads, field jobs, diesel, breakdowns, tool rentals, bills, and payments."""
from typing import Literal

from pydantic import BaseModel, Field as PydField

from app.timeutil import InputDatetime, IstDatetime


# --- Uploads ---
class UploadOut(BaseModel):
    name: str
    url: str
    content_type: str
    size_bytes: int


# --- Operator Field Jobs ---
class JobStartIn(BaseModel):
    meter_start: float = PydField(ge=0)
    lat: float | None = PydField(default=None, ge=-90, le=90)
    lng: float | None = PydField(default=None, ge=-180, le=180)
    start_photo_url: str | None = None


class JobStartOut(BaseModel):
    booking_id: int
    status: str
    meter_start: float
    started_at: IstDatetime
    start_lat: float | None = None
    start_lng: float | None = None
    start_photo_url: str | None = None


class JobLocationIn(BaseModel):
    lat: float = PydField(ge=-90, le=90)
    lng: float = PydField(ge=-180, le=180)
    stage: Literal["arriving", "at_start"] = "arriving"


class JobLocationOut(BaseModel):
    booking_id: int
    operator_name: str
    stage: str
    lat: float
    lng: float
    distance_km: float | None = None
    captured_at: IstDatetime
    map_url: str


class JobCompleteIn(BaseModel):
    meter_end: float = PydField(ge=0)
    acres_done: float | None = PydField(default=None, ge=0)
    stuck_minutes: int = PydField(default=0, ge=0)
    photo_url: str | None = None


class JobCompleteOut(BaseModel):
    booking_id: int
    meter_start: float
    meter_end: float
    hours_worked: float
    acres_done: float | None = None
    stuck_minutes: int
    stuck_waived_minutes: int
    photo_url: str | None = None
    completed_at: IstDatetime
    confirm_token: str | None = None
    confirm_url: str | None = None


class PublicConfirmActionIn(BaseModel):
    action: Literal["confirm", "dispute"]
    note: str | None = PydField(default=None, max_length=500)


class PublicConfirmOut(BaseModel):
    token: str
    booking_id: str
    farmer_name: str
    village: str
    field_label: str
    area_acres: float
    crop: str
    service: str
    machine_name: str
    operator_name: str
    job_date: str
    start_meter: float
    end_meter: float
    acres_covered: float
    stuck_minutes: int
    photo_captured: bool
    backend_bill_paise: int
    confirmed: bool
    dispute_note: str | None = None


class JobConfirmIn(BaseModel):
    farmer_name: str = PydField(min_length=1, max_length=120)


class JobConfirmOut(BaseModel):
    booking_id: int
    status: str
    confirmed_at: IstDatetime
    confirmed_by_name: str
    bill_id: int
    total_paise: int


class WaiveStuckIn(BaseModel):
    waive_minutes: int = PydField(gt=0)
    reason: str = PydField(min_length=1, max_length=300)


class WaiveStuckOut(BaseModel):
    booking_id: int
    stuck_minutes: int
    stuck_waived_minutes: int
    bill_id: int
    new_total_paise: int


# --- Diesel & Breakdowns ---
class DieselIn(BaseModel):
    resource_id: int
    booking_id: int | None = None
    litres: float = PydField(gt=0)
    amount_paise: int = PydField(ge=0)


class DieselOut(BaseModel):
    id: int
    resource_id: int
    booking_id: int | None = None
    litres: float
    amount_paise: int
    filled_at: IstDatetime


class BreakdownIn(BaseModel):
    resource_id: int
    booking_id: int | None = None
    note: str = PydField(min_length=1, max_length=500)


class AffectedBookingOut(BaseModel):
    booking_id: int
    farmer_id: int
    farmer_name: str
    phone: str
    start_at: IstDatetime
    notification_status: str
    backup_assigned: str | None = None


class BreakdownOut(BaseModel):
    id: int
    resource_id: int
    resource_name: str
    note: str
    reported_at: IstDatetime
    reassigned_count: int = 0
    affected_bookings: list[AffectedBookingOut]


# --- Tool Rentals ---
class ToolOutIn(BaseModel):
    condition_out: str = PydField(min_length=1, max_length=300)
    deposit_mode: Literal["cash", "upi"]


class ToolOutResp(BaseModel):
    booking_id: int
    resource_name: str
    out_at: IstDatetime
    due_at: IstDatetime
    deposit_paise: int
    deposit_status: str


class ToolInIn(BaseModel):
    condition_in: str = PydField(min_length=1, max_length=300)
    damage_paise: int = PydField(default=0, ge=0)
    returned_at: InputDatetime | None = None


class ToolInResp(BaseModel):
    booking_id: int
    in_at: IstDatetime
    late_days: int
    late_fee_paise: int
    damage_paise: int
    deposit_paise: int
    deposit_status: str
    deposit_applied_paise: int
    refund_paise: int
    bill_id: int
    total_paise: int
    due_paise: int


# --- Bills & Payments ---
class BillLineOut(BaseModel):
    text: str
    qty: float | None = None
    unit: str | None = None
    rate_paise: int | None = None
    amount_paise: int


class PaymentOut(BaseModel):
    id: int
    bill_id: int
    amount_paise: int
    mode: str
    reference: str | None = None
    reverses_payment_id: int | None = None
    reason: str | None = None
    received_at: IstDatetime


class BillListItemOut(BaseModel):
    id: int
    booking_id: int
    farmer_id: int
    farmer: str
    farmer_phone: str = ""
    village: str | None = None
    service: str = "seed_drill"
    date: str = ""
    total_paise: int
    paid_paise: int
    due_paise: int
    status: str
    gst_note: str = "No GST (agricultural machinery hire)"
    created_at: IstDatetime


class BillDetailOut(BillListItemOut):
    stuck_minutes: int = 0
    stuck_waived_minutes: int = 0
    lines: list[BillLineOut] = []
    payments: list[PaymentOut] = []


class RemindOut(BaseModel):
    notification_id: int
    bill_id: int
    status: str
    body: str


class PaymentCreateIn(BaseModel):
    bill_id: int
    amount_paise: int = PydField(gt=0)
    mode: Literal["cash", "upi"]
    reference: str | None = None


class PaymentActionOut(BaseModel):
    id: int
    bill_id: int
    amount_paise: int
    mode: str
    reference: str | None = None
    reverses_payment_id: int | None = None
    reason: str | None = None
    received_at: IstDatetime
    bill_status: str
    due_paise: int


class PaymentReverseIn(BaseModel):
    reason: str = PydField(min_length=1, max_length=300)
