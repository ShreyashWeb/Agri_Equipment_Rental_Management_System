"""Booking service: create, reschedule, cancel, priority, and schedule.

Used by both the REST API and the M5 AI chat tools so rules live in one place.
"""
from datetime import date, datetime, time, timedelta
import math

from sqlalchemy import select, update
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.errors import ApiError
from app.models.booking import Booking, BookingResource
from app.models.core import Farmer, Field, Resource, Service, User
from app.services.audit import log_audit
from app.services.availability import (
    find_free_resources,
    find_free_resources_explained,
    find_next_free_slot,
)
from app.services.jobs import make_confirm_token
from app.services.notifications import booking_confirmation_hindi, queue_notification
from app.services.pricing import compute_booking_plan
from app.timeutil import IST, ist_iso, now_utc


def _slot_taken_error(
    db: Session,
    *,
    missing_kind: str,
    required_kinds: list[str],
    duration_minutes: int,
    travel_minutes: int,
    after_dt: datetime,
    is_tool: bool,
    exclude_booking_id: int | None = None,
) -> ApiError:
    next_free = find_next_free_slot(
        db,
        required_kinds=required_kinds,
        duration_minutes=duration_minutes,
        travel_minutes=travel_minutes,
        after_dt=after_dt + timedelta(minutes=1),
        is_tool=is_tool,
        exclude_booking_id=exclude_booking_id,
    )
    label = missing_kind.replace("_", " ").title()
    return ApiError(
        409,
        "slot_taken",
        f"{label} is already booked",
        next_free=ist_iso(next_free) if next_free is not None else None,
    )


def _straw_reaper_suggestion(db: Session, *, booking: Booking, field: Field | None) -> dict | None:
    if booking.service != "harvester" or field is None:
        return None
    reaper = db.get(Service, "straw_reaper")
    if reaper is None or not reaper.active:
        return None
    speed = float(reaper.acres_per_hour or 1.5)
    duration = max(30, math.ceil((float(field.area_acres) / speed) * 60))
    next_free = find_next_free_slot(
        db,
        required_kinds=list(reaper.required_kinds),
        duration_minutes=duration,
        travel_minutes=booking.travel_minutes,
        after_dt=booking.end_at,
        is_tool=False,
    )
    return {
        "service": "straw_reaper",
        "message": "Book a straw reaper after harvest?",
        "next_free": next_free,
    }


def create_booking(
    db: Session,
    *,
    farmer_id: int,
    service_code: str,
    start_at: datetime,
    field_id: int | None = None,
    hours: float | None = None,
    days: int | None = None,
    tool_kind: str | None = None,
    wait_list: bool = False,
    channel: str = "web",
    actor_user_id: int | None = None,
) -> dict:
    farmer = db.get(Farmer, farmer_id)
    if farmer is None:
        raise ApiError(404, "not_found", "Farmer not found")
    service = db.get(Service, service_code)
    if service is None or not service.active:
        raise ApiError(404, "not_found", f"Service {service_code!r} not found")
    field = db.get(Field, field_id) if field_id is not None else None
    if field_id is not None and field is None:
        raise ApiError(404, "not_found", "Field not found")

    plan = compute_booking_plan(
        db,
        farmer=farmer,
        service=service,
        field=field,
        start_at=start_at,
        hours=hours,
        days=days,
        tool_kind=tool_kind,
    )
    is_tool = service.code == "small_tool"

    if wait_list:
        booking = Booking(
            farmer_id=farmer.id,
            field_id=field.id if field else None,
            service=service.code,
            channel=channel,
            start_at=plan.start_at,
            end_at=plan.end_at,
            travel_minutes=plan.travel_minutes,
            hours=plan.hours,
            days=plan.days,
            tool_kind=plan.tool_kind,
            acres_planned=plan.acres_planned,
            rate_paise=plan.rate_paise,
            estimate_paise=plan.estimate_paise,
            status="pending",
            created_by=actor_user_id,
        )
        db.add(booking)
        db.flush()
        hindi = booking_confirmation_hindi(farmer, booking, service)
        queue_notification(db, kind="booking_confirmed", farmer=farmer, booking_id=booking.id, body=hindi)
        db.commit()
        return {
            "id": booking.id,
            "status": booking.status,
            "start_at": booking.start_at,
            "end_at": booking.end_at,
            "travel_minutes": booking.travel_minutes,
            "estimate_paise": booking.estimate_paise,
            "resources": [],
            "allocation_reasons": [],
            "hindi_message": hindi,
            "suggestion": None,
        }

    period_start = plan.start_at - timedelta(minutes=plan.travel_minutes)
    period = Range(period_start, plan.end_at, bounds="[)")

    booking: Booking | None = None
    chosen: list[Resource] = []
    chosen_reasons: list[dict] = []
    last_missing = plan.required_kinds[0] if plan.required_kinds else "resource"

    target_village_id = field.village_id if field is not None else farmer.village_id
    for _ in range(3):
        resources, missing_kind, reasons = find_free_resources_explained(
            db,
            required_kinds=plan.required_kinds,
            period_start=period_start,
            period_end=plan.end_at,
            target_village_id=target_village_id,
        )
        if resources is None:
            assert missing_kind is not None
            raise _slot_taken_error(
                db,
                missing_kind=missing_kind,
                required_kinds=plan.required_kinds,
                duration_minutes=plan.duration_minutes,
                travel_minutes=plan.travel_minutes,
                after_dt=plan.start_at,
                is_tool=is_tool,
            )

        try:
            with db.begin_nested():
                candidate = Booking(
                    farmer_id=farmer.id,
                    field_id=field.id if field else None,
                    service=service.code,
                    channel=channel,
                    start_at=plan.start_at,
                    end_at=plan.end_at,
                    travel_minutes=plan.travel_minutes,
                    hours=plan.hours,
                    days=plan.days,
                    tool_kind=plan.tool_kind,
                    acres_planned=plan.acres_planned,
                    rate_paise=plan.rate_paise,
                    estimate_paise=plan.estimate_paise,
                    status="confirmed",
                    created_by=actor_user_id,
                )
                db.add(candidate)
                db.flush()
                for res in resources:
                    db.add(
                        BookingResource(
                            booking_id=candidate.id,
                            resource_id=res.id,
                            period=period,
                            active=True,
                        )
                    )
                db.flush()
                booking = candidate
                chosen = resources
                chosen_reasons = reasons
                break
        except IntegrityError as exc:
            if "no_overlap" not in str(exc.orig):
                raise
            last_missing = resources[0].kind if resources else last_missing

    if booking is None:
        raise _slot_taken_error(
            db,
            missing_kind=last_missing,
            required_kinds=plan.required_kinds,
            duration_minutes=plan.duration_minutes,
            travel_minutes=plan.travel_minutes,
            after_dt=plan.start_at,
            is_tool=is_tool,
        )

    hindi = booking_confirmation_hindi(farmer, booking, service)
    queue_notification(
        db,
        kind="booking_confirmed",
        farmer=farmer,
        booking_id=booking.id,
        body=hindi,
        template="booking_confirmed",
    )
    suggestion = _straw_reaper_suggestion(db, booking=booking, field=field)
    db.commit()

    return {
        "id": booking.id,
        "status": booking.status,
        "start_at": booking.start_at,
        "end_at": booking.end_at,
        "travel_minutes": booking.travel_minutes,
        "estimate_paise": booking.estimate_paise,
        "resources": [r.name for r in chosen],
        "allocation_reasons": chosen_reasons,
        "hindi_message": hindi,
        "suggestion": suggestion,
    }


def _booking_snapshot(b: Booking) -> dict:
    return {
        "status": b.status,
        "start_at": ist_iso(b.start_at),
        "end_at": ist_iso(b.end_at),
        "priority": b.priority,
        "priority_reason": b.priority_reason,
        "cancel_reason": b.cancel_reason,
    }


def patch_booking(
    db: Session,
    *,
    booking_id: int,
    start_at: datetime | None = None,
    status: str | None = None,
    cancel_reason: str | None = None,
    priority: int | None = None,
    priority_reason: str | None = None,
    actor_user_id: int,
) -> Booking:
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise ApiError(404, "not_found", "Booking not found")
    if booking.status in ("completed", "cancelled"):
        raise ApiError(400, "bad_request", f"Cannot modify a {booking.status} booking")

    before = _booking_snapshot(booking)
    actions: list[str] = []
    reason_for_audit: str | None = None

    if status == "cancelled":
        if not cancel_reason or not cancel_reason.strip():
            raise ApiError(400, "bad_request", "cancel_reason is required to cancel a booking")
        booking.status = "cancelled"
        booking.cancel_reason = cancel_reason.strip()
        db.execute(
            update(BookingResource)
            .where(BookingResource.booking_id == booking.id, BookingResource.active.is_(True))
            .values(active=False)
        )
        actions.append("booking_cancelled")
        reason_for_audit = booking.cancel_reason

    if priority is not None:
        if priority != 0 and (not priority_reason or not priority_reason.strip()):
            raise ApiError(400, "bad_request", "priority_reason is required when changing priority")
        booking.priority = priority
        booking.priority_reason = priority_reason.strip() if priority_reason else None
        actions.append("booking_priority_changed")
        reason_for_audit = reason_for_audit or booking.priority_reason

    if start_at is not None and booking.status != "cancelled":
        duration = booking.end_at - booking.start_at
        new_end = start_at + duration
        service = db.get(Service, booking.service)
        assert service is not None
        required_kinds = [booking.tool_kind] if booking.service == "small_tool" and booking.tool_kind else list(service.required_kinds)
        period_start = start_at - timedelta(minutes=booking.travel_minutes)
        period = Range(period_start, new_end, bounds="[)")

        if booking.status in ("confirmed", "in_progress"):
            target_vid = booking.field.village_id if booking.field is not None else booking.farmer.village_id
            resources, missing_kind = find_free_resources(
                db,
                required_kinds=required_kinds,
                period_start=period_start,
                period_end=new_end,
                exclude_booking_id=booking.id,
                target_village_id=target_vid,
            )
            if resources is None:
                assert missing_kind is not None
                raise _slot_taken_error(
                    db,
                    missing_kind=missing_kind,
                    required_kinds=required_kinds,
                    duration_minutes=int(duration.total_seconds() // 60),
                    travel_minutes=booking.travel_minutes,
                    after_dt=start_at,
                    is_tool=(booking.service == "small_tool"),
                    exclude_booking_id=booking.id,
                )
            try:
                with db.begin_nested():
                    db.execute(
                        update(BookingResource)
                        .where(BookingResource.booking_id == booking.id, BookingResource.active.is_(True))
                        .values(active=False)
                    )
                    for res in resources:
                        db.add(BookingResource(booking_id=booking.id, resource_id=res.id, period=period, active=True))
                    db.flush()
            except IntegrityError as exc:
                if "no_overlap" not in str(exc.orig):
                    raise
                raise _slot_taken_error(
                    db,
                    missing_kind=required_kinds[0],
                    required_kinds=required_kinds,
                    duration_minutes=int(duration.total_seconds() // 60),
                    travel_minutes=booking.travel_minutes,
                    after_dt=start_at,
                    is_tool=(booking.service == "small_tool"),
                    exclude_booking_id=booking.id,
                )

        booking.start_at = start_at
        booking.end_at = new_end
        actions.append("booking_rescheduled")

    if not actions:
        raise ApiError(400, "bad_request", "No changes provided")

    booking.updated_at = now_utc()
    db.flush()
    log_audit(
        db,
        action=",".join(actions),
        entity="booking",
        entity_id=booking.id,
        user_id=actor_user_id,
        reason=reason_for_audit,
        before=before,
        after=_booking_snapshot(booking),
    )
    db.commit()
    db.refresh(booking)
    return booking


def get_schedule(db: Session, *, target_date: date, user: User) -> dict:
    day_start = datetime.combine(target_date, time(0, 0), tzinfo=IST)
    day_end = day_start + timedelta(days=1)

    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.farmer).selectinload(Farmer.village),
            selectinload(Booking.field),
            selectinload(Booking.reservations).selectinload(BookingResource.resource),
        )
        .where(
            Booking.status.in_(("confirmed", "in_progress", "completed")),
            Booking.start_at < day_end,
            Booking.end_at > day_start,
        )
        .order_by(Booking.start_at.asc(), Booking.priority.desc(), Booking.requested_at.asc())
    )

    if user.role == "operator":
        op_res = db.scalar(select(Resource).where(Resource.user_id == user.id))
        if op_res is None:
            return {"date": target_date.isoformat(), "items": [], "waiting_queue": []}
        stmt = stmt.where(
            Booking.reservations.any(
                (BookingResource.resource_id == op_res.id) & (BookingResource.active.is_(True))
            )
        )

    bookings = db.scalars(stmt).all()
    items = [
        {
            "booking_id": b.id,
            "farmer_name": b.farmer.name,
            "village": b.farmer.village.name if b.farmer.village else None,
            "field_label": b.field.label if b.field else None,
            "area_acres": float(b.field.area_acres) if b.field else None,
            "service": b.service,
            "status": b.status,
            "start_at": b.start_at,
            "end_at": b.end_at,
            "travel_minutes": b.travel_minutes,
            "priority": b.priority,
            "requested_at": b.requested_at,
            "resources": [r.resource.name for r in b.reservations if r.active],
            "confirm_token": make_confirm_token(b.id),
        }
        for b in bookings
    ]

    waiting_queue: list[dict] = []
    if user.role != "operator":
        pending = db.scalars(
            select(Booking)
            .options(selectinload(Booking.farmer).selectinload(Farmer.village))
            .where(Booking.status == "pending")
            .order_by(Booking.priority.desc(), Booking.requested_at.asc())
        ).all()
        waiting_queue = [
            {
                "booking_id": b.id,
                "farmer_name": b.farmer.name,
                "village": b.farmer.village.name if b.farmer.village else None,
                "service": b.service,
                "status": b.status,
                "priority": b.priority,
                "requested_at": b.requested_at,
            }
            for b in pending
        ]

    return {"date": target_date.isoformat(), "items": items, "waiting_queue": waiting_queue}
