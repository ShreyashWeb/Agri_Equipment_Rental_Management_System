"""Availability, bookings, and schedule routes."""
from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.db import get_db
from app.models.core import User
from app.schemas.bookings import (
    AvailabilityOut,
    BookingCreate,
    BookingCreateOut,
    BookingPatch,
    BookingPatchOut,
    ScheduleOut,
)
from app.services.availability import get_available_slots
from app.services.bookings import create_booking, get_schedule, patch_booking
from app.timeutil import now_utc, to_ist

router = APIRouter(tags=["bookings"])


@router.get("/availability", response_model=AvailabilityOut)
def availability(
    service: str = Query(...),
    date: date = Query(...),
    village_id: int | None = Query(default=None),
    hours: float | None = Query(default=None, gt=0, le=24),
    field_id: int | None = Query(default=None),
    days: int | None = Query(default=None, ge=1, le=30),
    tool_kind: str | None = Query(default=None),
    _: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> AvailabilityOut:
    result = get_available_slots(
        db,
        service_code=service,
        target_date=date,
        village_id=village_id,
        hours=hours,
        field_id=field_id,
        days=days,
        tool_kind=tool_kind,
    )
    return AvailabilityOut(**result)


@router.post("/bookings", response_model=BookingCreateOut, status_code=201)
def post_booking(
    body: BookingCreate,
    user: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> BookingCreateOut:
    result = create_booking(
        db,
        farmer_id=body.farmer_id,
        service_code=body.service,
        start_at=body.start_at,
        field_id=body.field_id,
        hours=body.hours,
        days=body.days,
        tool_kind=body.tool_kind,
        wait_list=body.wait_list,
        channel="web",
        actor_user_id=user.id,
    )
    return BookingCreateOut(**result)


@router.patch("/bookings/{booking_id}", response_model=BookingPatchOut)
def patch_booking_route(
    booking_id: int,
    body: BookingPatch,
    user: User = Depends(require("manager")),
    db: Session = Depends(get_db),
) -> BookingPatchOut:
    booking = patch_booking(
        db,
        booking_id=booking_id,
        start_at=body.start_at,
        status=body.status,
        cancel_reason=body.cancel_reason,
        priority=body.priority,
        priority_reason=body.priority_reason,
        actor_user_id=user.id,
    )
    return BookingPatchOut(
        id=booking.id,
        status=booking.status,
        start_at=booking.start_at,
        end_at=booking.end_at,
        priority=booking.priority,
        priority_reason=booking.priority_reason,
        cancel_reason=booking.cancel_reason,
    )


@router.get("/schedule", response_model=ScheduleOut)
def schedule(
    date: date | None = Query(default=None),
    user: User = Depends(require("manager", "staff", "operator")),
    db: Session = Depends(get_db),
) -> ScheduleOut:
    target = date or to_ist(now_utc()).date()
    result = get_schedule(db, target_date=target, user=user)
    return ScheduleOut(**result)
