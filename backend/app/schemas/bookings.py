"""Schemas for availability, bookings, and schedule."""
from typing import Literal

from pydantic import BaseModel, Field as PydField

from app.timeutil import InputDatetime, IstDatetime

ServiceCode = Literal["rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool"]
ToolKind = Literal["sprayer", "water_pump"]


class SlotOut(BaseModel):
    start_at: IstDatetime
    end_at: IstDatetime


class AvailabilityOut(BaseModel):
    service: str
    date: str
    travel_minutes: int
    duration_minutes: int
    slots: list[SlotOut]


class BookingCreate(BaseModel):
    farmer_id: int
    service: ServiceCode
    start_at: InputDatetime
    field_id: int | None = None
    hours: float | None = PydField(default=None, gt=0, le=24)
    days: int | None = PydField(default=None, ge=1, le=30)
    tool_kind: ToolKind | None = None
    wait_list: bool = False


class SuggestionOut(BaseModel):
    service: str
    message: str
    next_free: IstDatetime | None = None


class AllocationReasonOut(BaseModel):
    resource_name: str
    kind: str
    candidates_considered: int
    reason: str


class BookingCreateOut(BaseModel):
    id: int
    status: str
    start_at: IstDatetime
    end_at: IstDatetime
    travel_minutes: int
    estimate_paise: int
    resources: list[str]
    allocation_reasons: list[AllocationReasonOut] = []
    hindi_message: str
    suggestion: SuggestionOut | None = None


class BookingPatch(BaseModel):
    start_at: InputDatetime | None = None
    status: Literal["cancelled"] | None = None
    cancel_reason: str | None = None
    priority: int | None = None
    priority_reason: str | None = None


class BookingPatchOut(BaseModel):
    id: int
    status: str
    start_at: IstDatetime
    end_at: IstDatetime
    priority: int
    priority_reason: str | None = None
    cancel_reason: str | None = None


class ScheduleItemOut(BaseModel):
    booking_id: int
    farmer_name: str
    village: str | None = None
    field_label: str | None = None
    area_acres: float | None = None
    service: str
    status: str
    start_at: IstDatetime
    end_at: IstDatetime
    travel_minutes: int
    priority: int
    requested_at: IstDatetime
    resources: list[str]
    confirm_token: str | None = None


class QueueItemOut(BaseModel):
    booking_id: int
    farmer_name: str
    village: str | None = None
    service: str
    status: str
    priority: int
    requested_at: IstDatetime


class ScheduleOut(BaseModel):
    date: str
    items: list[ScheduleItemOut]
    waiting_queue: list[QueueItemOut]
