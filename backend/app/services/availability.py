"""Availability engine: finds free resources, daily free slots, and next free slot."""
from datetime import date, datetime, time, timedelta

from sqlalchemy import exists, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.orm import Session

from app.config import get_settings
from app.errors import ApiError
from app.models.booking import Booking, BookingResource
from app.models.core import Farmer, Field, Resource, Service, Village
from app.services.pricing import compute_duration_and_kinds
from app.services.travel import get_travel_minutes, haversine_km
from app.timeutil import IST, now_utc, to_ist


def _pick_best_fit_with_reason(
    db: Session,
    candidates: list[Resource],
    *,
    period_start: datetime,
    target_village: Village | None,
    exclude_booking_id: int | None,
) -> tuple[Resource, dict]:
    """Rank available resources using a deterministic Best-Fit Fleet Allocation score:
      1. Service headroom (prefer healthy tractors/harvesters far from service due)
      2. Daily load balancing (spread work fairly across all tractors, implements, operators)
      3. Same-village clustering (prefer a machine/operator finishing in the same village within 90 min)
      4. Recent operator GPS proximity to target village (within 3 hours)

    Returns (best_resource, reason_dict).
    """
    if len(candidates) == 1:
        only = candidates[0]
        tags = ["Only available unit for this slot"]
        if only.next_service_hours is not None:
            rem = float(only.next_service_hours - only.engine_hours)
            if rem > 0:
                tags.append(f"{int(round(rem))}h service headroom")
        return only, {
            "resource_name": only.name,
            "kind": only.kind,
            "candidates_considered": 1,
            "reason": " • ".join(tags),
        }

    candidate_ids = [c.id for c in candidates]
    day_ist = to_ist(period_start).date()
    day_start = datetime.combine(day_ist, time(0, 0), tzinfo=IST)
    day_end = day_start + timedelta(days=1)
    day_window = Range(day_start, day_end, bounds="[)")

    # Fetch same-day active reservations for all candidates in one query
    day_stmt = (
        select(
            BookingResource.resource_id,
            Booking.end_at,
            Field.village_id.label("field_village_id"),
            Farmer.village_id.label("farmer_village_id"),
        )
        .join(Booking, Booking.id == BookingResource.booking_id)
        .join(Farmer, Farmer.id == Booking.farmer_id)
        .outerjoin(Field, Field.id == Booking.field_id)
        .where(
            BookingResource.resource_id.in_(candidate_ids),
            BookingResource.active.is_(True),
            Booking.status.in_(("confirmed", "in_progress", "completed")),
            BookingResource.period.op("&&")(day_window),
        )
    )
    if exclude_booking_id is not None:
        day_stmt = day_stmt.where(Booking.id != exclude_booking_id)

    day_jobs: dict[int, int] = {cid: 0 for cid in candidate_ids}
    same_village_nearby: set[int] = set()
    cluster_earliest = period_start - timedelta(minutes=90)

    for rid, end_at, field_vid, farmer_vid in db.execute(day_stmt).all():
        day_jobs[rid] = day_jobs.get(rid, 0) + 1
        job_vid = field_vid if field_vid is not None else farmer_vid
        if (
            target_village is not None
            and job_vid == target_village.id
            and cluster_earliest <= end_at <= period_start + timedelta(minutes=30)
        ):
            same_village_nearby.add(rid)

    now = now_utc()
    gps_distances: dict[int, float] = {}

    def _rank_key(res: Resource) -> tuple[float, float, int]:
        score = 0.0

        # 1. Service headroom for powered machines
        if res.next_service_hours is not None:
            remaining = float(res.next_service_hours - res.engine_hours)
            if remaining <= 0:
                score -= 60.0
            elif remaining <= 15:
                score -= 25.0
            else:
                score += min(15.0, remaining / 10.0)

        # 2. Fair daily load balancing across the fleet
        score -= 20.0 * day_jobs.get(res.id, 0)

        # 3. Same-village clustering bonus (reduces deadhead travel & diesel)
        if res.id in same_village_nearby:
            score += 45.0

        # 4. Operator live GPS proximity bonus (if captured within last 3 hours)
        if (
            res.type == "operator"
            and target_village is not None
            and target_village.lat is not None
            and target_village.lng is not None
            and res.last_lat is not None
            and res.last_lng is not None
            and res.last_location_at is not None
            and (now - res.last_location_at) <= timedelta(hours=3)
        ):
            dist_km = haversine_km(
                float(res.last_lat), float(res.last_lng), float(target_village.lat), float(target_village.lng)
            )
            gps_distances[res.id] = dist_km
            score += max(0.0, 20.0 - dist_km * 2.0)

        # Higher score first; tie-break by lower engine_hours, then lower id
        return (-score, float(res.engine_hours), res.id)

    best = min(candidates, key=_rank_key)

    tags: list[str] = []
    if best.id in same_village_nearby:
        tags.append("Same-village cluster (saves travel)")
    if best.id in gps_distances:
        tags.append(f"{gps_distances[best.id]:.1f} km from village (live GPS)")
    jobs_today = day_jobs.get(best.id, 0)
    tags.append(f"{jobs_today} job{'s' if jobs_today != 1 else ''} today")
    if best.next_service_hours is not None:
        rem = float(best.next_service_hours - best.engine_hours)
        if rem > 15:
            tags.append(f"{int(round(rem))}h service headroom")
        elif rem > 0:
            tags.append(f"{int(round(rem))}h to service")
        else:
            tags.append("Service due")
    if not tags:
        tags.append("Lowest engine hours")

    return best, {
        "resource_name": best.name,
        "kind": best.kind,
        "candidates_considered": len(candidates),
        "reason": " • ".join(tags),
    }


def _pick_best_fit(
    db: Session,
    candidates: list[Resource],
    *,
    period_start: datetime,
    target_village: Village | None,
    exclude_booking_id: int | None,
) -> Resource:
    best, _ = _pick_best_fit_with_reason(
        db,
        candidates,
        period_start=period_start,
        target_village=target_village,
        exclude_booking_id=exclude_booking_id,
    )
    return best


def find_free_resources_explained(
    db: Session,
    *,
    required_kinds: list[str],
    period_start: datetime,
    period_end: datetime,
    exclude_booking_id: int | None = None,
    target_village_id: int | None = None,
) -> tuple[list[Resource] | None, str | None, list[dict]]:
    """Pick the best-fit available resource per required kind, returning human-readable reasons."""
    period = Range(period_start, period_end, bounds="[)")
    target_village = db.get(Village, target_village_id) if target_village_id is not None else None
    chosen: list[Resource] = []
    reasons: list[dict] = []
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
                (Resource.next_service_hours.is_(None)) | (Resource.engine_hours < Resource.next_service_hours),
                ~exists(select(1).where(*overlap_filter)),
            )
            .order_by(Resource.id)
        )
        if chosen_ids:
            stmt = stmt.where(Resource.id.notin_(chosen_ids))

        candidates = list(db.scalars(stmt).all())
        if not candidates:
            return None, kind, []
        best, reason = _pick_best_fit_with_reason(
            db,
            candidates,
            period_start=period_start,
            target_village=target_village,
            exclude_booking_id=exclude_booking_id,
        )
        chosen.append(best)
        reasons.append(reason)
        chosen_ids.add(best.id)

    return chosen, None, reasons


def find_free_resources(
    db: Session,
    *,
    required_kinds: list[str],
    period_start: datetime,
    period_end: datetime,
    exclude_booking_id: int | None = None,
    target_village_id: int | None = None,
) -> tuple[list[Resource] | None, str | None]:
    """Pick the best-fit available resource per required kind for [period_start, period_end).

    Returns (resources, None) on success, or (None, missing_kind) if any kind has no free resource.
    """
    chosen, missing, _ = find_free_resources_explained(
        db,
        required_kinds=required_kinds,
        period_start=period_start,
        period_end=period_end,
        exclude_booking_id=exclude_booking_id,
        target_village_id=target_village_id,
    )
    return chosen, missing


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
