"""Availability engine: finds free resources, daily free slots, and next free slot."""
from datetime import date, datetime, time, timedelta

from sqlalchemy import exists, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import ApiError
from app.models.booking import BookingResource
from app.models.core import Field, Resource, Service, Village
from app.services.pricing import compute_duration_and_kinds
from app.services.travel import get_travel_minutes
from app.timeutil import IST, to_ist


def find_free_resources(
    db: Session,
    *,
    required_kinds: list[str],
    period_start: datetime,
    period_end: datetime,
    exclude_booking_id: int | None = None,
) -> tuple[list[Resource] | None, str | None]:
    """Pick one available resource per required kind for [period_start, period_end).

    Returns (resources, None) on success, or (None, missing_kind) if any kind has no free resource.
    """
    period = Range(period_start, period_end, bounds="[)")
    chosen: list[Resource] = []
    chosen_ids: set[int] = set()

    for kind in required_kinds:
        overlap_filter = [
            BookingResource.resource_id == Resource.id,
            BookingResource.active.is_(True),
            BookingResource.period.op("&&")(period),
        ]
        if exclude_booking_id is not None:
            overlap_filter.append(BookingResource.booking_id != exclude_booking_id)

        stmt = (
            select(Resource)
            .where(
                Resource.kind == kind,
                Resource.status == "available",
                ~exists(select(1).where(*overlap_filter)),
            )
            .order_by(Resource.id)
        )
        if chosen_ids:
            stmt = stmt.where(Resource.id.notin_(chosen_ids))

        res = db.scalars(stmt).first()
        if res is None:
            return None, kind
        chosen.append(res)
        chosen_ids.add(res.id)

    return chosen, None


def _snap_up_to_slot(dt: datetime, slot_minutes: int) -> datetime:
    ist_dt = to_ist(dt).replace(second=0, microsecond=0)
    rem = ist_dt.minute % slot_minutes
    if rem != 0:
        ist_dt += timedelta(minutes=slot_minutes - rem)
    return ist_dt


def find_next_free_slot(
    db: Session,
    *,
    required_kinds: list[str],
    duration_minutes: int,
    travel_minutes: int,
    after_dt: datetime,
    is_tool: bool = False,
    exclude_booking_id: int | None = None,
    max_days: int = 7,
) -> datetime | None:
    """Scan 30-minute slots starting at/after after_dt within working hours (06:00-19:00 IST)."""
    settings = get_settings()
    step = timedelta(minutes=settings.slot_minutes)
    dur = timedelta(minutes=duration_minutes)
    travel = timedelta(minutes=travel_minutes)

    cursor = _snap_up_to_slot(after_dt, settings.slot_minutes)
    start_day = cursor.date()

    for day_offset in range(max_days + 1):
        d = start_day + timedelta(days=day_offset)
        day_open = datetime.combine(d, time(settings.work_start_hour, 0), tzinfo=IST)
        day_close = datetime.combine(d, time(settings.work_end_hour, 0), tzinfo=IST)

        slot_start = max(cursor, day_open) if day_offset == 0 else day_open
        while True:
            slot_end = slot_start + dur
            if is_tool:
                if slot_start >= day_close:
                    break
            else:
                if slot_end > day_close:
                    break

            resources, _ = find_free_resources(
                db,
                required_kinds=required_kinds,
                period_start=slot_start - travel,
                period_end=slot_end,
                exclude_booking_id=exclude_booking_id,
            )
            if resources is not None:
                return slot_start
            slot_start += step

    return None


def get_available_slots(
    db: Session,
    *,
    service_code: str,
    target_date: date,
    village_id: int | None = None,
    hours: float | None = None,
    field_id: int | None = None,
    days: int | None = None,
    tool_kind: str | None = None,
) -> dict:
    service = db.get(Service, service_code)
    if service is None or not service.active:
        raise ApiError(404, "not_found", f"Service {service_code!r} not found")

    field = db.get(Field, field_id) if field_id is not None else None
    if field_id is not None and field is None:
        raise ApiError(404, "not_found", "Field not found")

    duration_minutes, required_kinds, *_ = compute_duration_and_kinds(
        db, service=service, field=field, hours=hours, days=days, tool_kind=tool_kind
    )

    is_tool = service.code == "small_tool"
    if is_tool:
        travel_minutes = 0
    else:
        vid = village_id or (field.village_id if field is not None else None)
        village = db.get(Village, vid) if vid is not None else None
        if vid is not None and village is None:
            raise ApiError(404, "not_found", "Village not found")
        travel_minutes = get_travel_minutes(db, village)

    settings = get_settings()
    step = timedelta(minutes=settings.slot_minutes)
    dur = timedelta(minutes=duration_minutes)
    travel = timedelta(minutes=travel_minutes)

    day_open = datetime.combine(target_date, time(settings.work_start_hour, 0), tzinfo=IST)
    day_close = datetime.combine(target_date, time(settings.work_end_hour, 0), tzinfo=IST)

    slots: list[dict] = []
    slot_start = day_open
    while True:
        slot_end = slot_start + dur
        if is_tool:
            if slot_start >= day_close:
                break
        else:
            if slot_end > day_close:
                break

        resources, _ = find_free_resources(
            db,
            required_kinds=required_kinds,
            period_start=slot_start - travel,
            period_end=slot_end,
        )
        if resources is not None:
            slots.append({"start_at": slot_start, "end_at": slot_end})
        slot_start += step

    return {
        "service": service.code,
        "date": target_date.isoformat(),
        "travel_minutes": travel_minutes,
        "duration_minutes": duration_minutes,
        "slots": slots,
    }
