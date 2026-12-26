"""Field job workflow: start -> complete -> confirm (auto-bill + engine_hours) -> manager stuck-time waiver."""
from decimal import Decimal, ROUND_HALF_UP

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.errors import ApiError
from app.models.booking import Booking, BookingResource
from app.models.core import Farmer, Field, Resource, Service, User, Village
from app.models.money import Bill, BillLine
from app.models.work import Breakdown, DieselLog, JobRecord
from app.services.audit import log_audit
from app.services.availability import find_free_resources_explained
from app.services.notifications import breakdown_delay_hindi, queue_notification
from app.services.pricing import round_paise
from app.services.travel import haversine_km
from app.timeutil import now_utc


def require_operator_booking(db: Session, booking_id: int, user: User) -> Booking:
    """Verify the booking exists, is a field service, and is assigned to this operator."""
    booking = db.scalar(
        select(Booking)
        .options(selectinload(Booking.reservations).selectinload(BookingResource.resource))
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise ApiError(404, "not_found", "Booking not found")
    if booking.service == "small_tool":
        raise ApiError(400, "bad_request", "Small tool rentals use /tools endpoints, not /jobs")

    op_res = db.scalar(select(Resource).where(Resource.user_id == user.id))
    assigned = op_res is not None and any(
        r.active and r.resource_id == op_res.id for r in booking.reservations
    )
    if not assigned:
        raise ApiError(403, "forbidden", "This job is not assigned to you")
    return booking


def _distance_to_booking_village_km(db: Session, booking: Booking, lat: float, lng: float) -> float | None:
    village_id: int | None = None
    if booking.field_id is not None:
        field = db.get(Field, booking.field_id)
        if field is not None:
            village_id = field.village_id
    if village_id is None:
        farmer = db.get(Farmer, booking.farmer_id)
        if farmer is not None:
            village_id = farmer.village_id
    if village_id is None:
        return None
    village = db.get(Village, village_id)
    if village is None or village.lat is None or village.lng is None:
        return None
    return round(haversine_km(lat, lng, float(village.lat), float(village.lng)), 2)


def record_operator_location(
    db: Session, *, booking_id: int, lat: float, lng: float, stage: str, user: User
) -> dict:
    booking = require_operator_booking(db, booking_id, user)
    if booking.status in ("completed", "cancelled"):
        raise ApiError(400, "bad_request", f"Cannot share location for a {booking.status} booking")

    op_res = db.scalar(select(Resource).where(Resource.user_id == user.id))
    assert op_res is not None
    now = now_utc()
    dec_lat = Decimal(f"{lat:.6f}")
    dec_lng = Decimal(f"{lng:.6f}")

    op_res.last_lat = dec_lat
    op_res.last_lng = dec_lng
    op_res.last_location_at = now
    op_res.last_location_stage = stage
    op_res.last_location_booking_id = booking.id

    job = db.scalar(select(JobRecord).where(JobRecord.booking_id == booking.id))
    if job is not None and (job.start_lat is None or stage == "at_start"):
        job.start_lat = dec_lat
        job.start_lng = dec_lng
        job.start_location_at = now

    dist_km = _distance_to_booking_village_km(db, booking, lat, lng)
    db.commit()
    return {
        "booking_id": booking.id,
        "operator_name": op_res.name,
        "stage": stage,
        "lat": float(dec_lat),
        "lng": float(dec_lng),
        "distance_km": dist_km,
        "captured_at": now,
        "map_url": f"https://www.google.com/maps?q={float(dec_lat)},{float(dec_lng)}",
    }


def start_job(
    db: Session,
    *,
    booking_id: int,
    meter_start: float,
    user: User,
    lat: float | None = None,
    lng: float | None = None,
    start_photo_url: str | None = None,
) -> JobRecord:
    booking = require_operator_booking(db, booking_id, user)
    if booking.status != "confirmed":
        raise ApiError(400, "bad_request", f"Cannot start a booking in status {booking.status!r}")
    if db.scalar(select(JobRecord).where(JobRecord.booking_id == booking.id)) is not None:
        raise ApiError(409, "conflict", "Job already started")

    now = now_utc()
    dec_start = Decimal(str(meter_start)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    dec_lat = Decimal(f"{lat:.6f}") if lat is not None and lng is not None else None
    dec_lng = Decimal(f"{lng:.6f}") if lat is not None and lng is not None else None

    job = JobRecord(
        booking_id=booking.id,
        operator_user_id=user.id,
        meter_start=dec_start,
        start_photo_url=start_photo_url,
        start_lat=dec_lat,
        start_lng=dec_lng,
        start_location_at=now if dec_lat is not None else None,
    )
    if dec_lat is not None and dec_lng is not None:
        op_res = db.scalar(select(Resource).where(Resource.user_id == user.id))
        if op_res is not None:
            op_res.last_lat = dec_lat
            op_res.last_lng = dec_lng
            op_res.last_location_at = now
            op_res.last_location_stage = "at_start"
            op_res.last_location_booking_id = booking.id

    booking.status = "in_progress"
    booking.updated_at = now
    db.add(job)
    db.commit()
    db.refresh(job)
    return job


def complete_job(
    db: Session,
    *,
    booking_id: int,
    meter_end: float,
    acres_done: float | None,
    stuck_minutes: int,
    photo_url: str | None,
    user: User,
) -> JobRecord:
    booking = require_operator_booking(db, booking_id, user)
    if booking.status != "in_progress":
        raise ApiError(400, "bad_request", "Job must be started before completing")

    job = db.scalar(select(JobRecord).where(JobRecord.booking_id == booking.id))
    if job is None:
        raise ApiError(400, "bad_request", "Job has not been started")
    if job.confirmed_at is not None:
        raise ApiError(400, "bad_request", "Job is already confirmed")

    dec_end = Decimal(str(meter_end)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
    if dec_end < job.meter_start:
        raise ApiError(400, "bad_request", "End meter reading cannot be below start meter")

    service = db.get(Service, booking.service)
    assert service is not None
    dec_acres: Decimal | None = None
    if service.unit == "acre":
        if acres_done is None or acres_done <= 0:
            raise ApiError(400, "bad_request", f"acres_done (> 0) is required for {service.code}")
        dec_acres = Decimal(str(acres_done)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)
    elif acres_done is not None:
        dec_acres = Decimal(str(acres_done)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)

    job.meter_end = dec_end
    job.acres_done = dec_acres
    job.stuck_minutes = stuck_minutes
    job.photo_url = photo_url
    job.completed_at = now_utc()
    db.commit()
    db.refresh(job)
    return job


def confirm_job(db: Session, *, booking_id: int, farmer_name: str, user: User) -> dict:
    booking = require_operator_booking(db, booking_id, user)
    job = db.scalar(select(JobRecord).where(JobRecord.booking_id == booking.id))
    if job is None or job.completed_at is None or job.meter_end is None:
        raise ApiError(400, "bad_request", "Job must be completed before farmer confirmation")
    if job.confirmed_at is not None:
        raise ApiError(409, "conflict", "Job is already confirmed")

    service = db.get(Service, booking.service)
    assert service is not None

    hours_worked = job.meter_end - job.meter_start
    if service.unit == "hour":
        total_paise = round_paise(hours_worked * Decimal(booking.rate_paise))
        line = BillLine(
            text=f"{service.name_en}, {hours_worked:.1f} hours",
            qty=hours_worked,
            unit="hour",
            rate_paise=booking.rate_paise,
            amount_paise=total_paise,
            sort=0,
        )
    else:  # acre
        assert job.acres_done is not None
        total_paise = round_paise(job.acres_done * Decimal(booking.rate_paise))
        line = BillLine(
            text=f"{service.name_en}, {job.acres_done:.2f} acres",
            qty=job.acres_done,
            unit="acre",
            rate_paise=booking.rate_paise,
            amount_paise=total_paise,
            sort=0,
        )

    confirmed_at = now_utc()
    job.confirmed_at = confirmed_at
    job.confirmed_by_name = farmer_name.strip()
    booking.status = "completed"
    booking.updated_at = confirmed_at

    # Update engine_hours on the main powered machine (tractor or harvester)
    for res_link in booking.reservations:
        if res_link.active and res_link.resource.type in ("tractor", "harvester"):
            res_link.resource.engine_hours = (res_link.resource.engine_hours + hours_worked).quantize(
                Decimal("0.1"), rounding=ROUND_HALF_UP
            )

    bill = Bill(
        farmer_id=booking.farmer_id,
        booking_id=booking.id,
        total_paise=total_paise,
        paid_paise=0,
        status="paid" if total_paise == 0 else "unpaid",
    )
    db.add(bill)
    db.flush()
    line.bill_id = bill.id
    db.add(line)

    db.commit()
    return {
        "booking_id": booking.id,
        "status": booking.status,
        "confirmed_at": confirmed_at,
        "confirmed_by_name": job.confirmed_by_name,
        "bill_id": bill.id,
        "total_paise": bill.total_paise,
    }


def waive_stuck_time(
    db: Session, *, booking_id: int, waive_minutes: int, reason: str, user: User
) -> dict:
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise ApiError(404, "not_found", "Booking not found")
    job = db.scalar(select(JobRecord).where(JobRecord.booking_id == booking.id))
    if job is None or job.confirmed_at is None:
        raise ApiError(400, "bad_request", "Job must be confirmed before waiving stuck time")
    if job.stuck_minutes <= 0:
        raise ApiError(400, "bad_request", "No stuck time recorded on this job")
    if job.stuck_waived_minutes + waive_minutes > job.stuck_minutes:
        raise ApiError(400, "bad_request", "Waived minutes cannot exceed recorded stuck_minutes")

    bill = db.scalar(select(Bill).where(Bill.booking_id == booking.id).with_for_update())
    if bill is None:
        raise ApiError(404, "not_found", "Bill not found")

    service = db.get(Service, booking.service)
    assert service is not None
    # Hourly services (rotavator) reduce the bill proportionally; acre services record a Rs 0 waiver line.
    if service.unit == "hour":
        waiver_paise = round_paise(Decimal(waive_minutes) / Decimal(60) * Decimal(booking.rate_paise))
    else:
        waiver_paise = 0

    new_total = bill.total_paise - waiver_paise
    if new_total < 0:
        new_total = 0
        waiver_paise = bill.total_paise
    if new_total < bill.paid_paise:
        raise ApiError(
            400,
            "bad_request",
            "Bill already has payments above the new total; reverse excess payment first",
        )

    before = {"stuck_waived_minutes": job.stuck_waived_minutes, "bill_total_paise": bill.total_paise}

    job.stuck_waived_minutes += waive_minutes
    job.stuck_waived_by = user.id
    job.stuck_waived_at = now_utc()

    next_sort = len(bill.lines)
    db.add(
        BillLine(
            bill_id=bill.id,
            text=f"Stuck time waived ({waive_minutes} min): {reason.strip()}",
            qty=Decimal(waive_minutes),
            unit="min",
            rate_paise=booking.rate_paise if service.unit == "hour" else 0,
            amount_paise=-waiver_paise,
            sort=next_sort,
        )
    )
    bill.total_paise = new_total
    bill.status = "paid" if bill.paid_paise == new_total else ("part_paid" if bill.paid_paise > 0 else "unpaid")

    log_audit(
        db,
        action="stuck_time_waived",
        entity="job_record",
        entity_id=job.id,
        user_id=user.id,
        reason=reason.strip(),
        before=before,
        after={"stuck_waived_minutes": job.stuck_waived_minutes, "bill_total_paise": bill.total_paise},
    )
    db.commit()
    return {
        "booking_id": booking.id,
        "stuck_minutes": job.stuck_minutes,
        "stuck_waived_minutes": job.stuck_waived_minutes,
        "bill_id": bill.id,
        "new_total_paise": bill.total_paise,
    }


def record_diesel(
    db: Session,
    *,
    resource_id: int,
    booking_id: int | None,
    litres: float,
    amount_paise: int,
    user: User,
) -> DieselLog:
    res = db.get(Resource, resource_id)
    if res is None:
        raise ApiError(404, "not_found", "Machine not found")
    if res.type == "operator":
        raise ApiError(400, "bad_request", "Diesel must be logged against a machine, not an operator")
    if booking_id is not None:
        if user.role == "operator":
            require_operator_booking(db, booking_id, user)
        elif db.get(Booking, booking_id) is None:
            raise ApiError(404, "not_found", "Booking not found")

    log = DieselLog(
        resource_id=res.id,
        booking_id=booking_id,
        litres=Decimal(str(litres)).quantize(Decimal("0.01"), rounding=ROUND_HALF_UP),
        amount_paise=amount_paise,
        by_user=user.id,
    )
    db.add(log)
    db.commit()
    db.refresh(log)
    return log


def report_breakdown(
    db: Session,
    *,
    resource_id: int,
    booking_id: int | None,
    note: str,
    user: User,
) -> dict:
    res = db.get(Resource, resource_id)
    if res is None:
        raise ApiError(404, "not_found", "Machine not found")
    if res.type == "operator":
        raise ApiError(400, "bad_request", "Cannot report a breakdown on an operator")
    if booking_id is not None:
        if user.role == "operator":
            require_operator_booking(db, booking_id, user)
        elif db.get(Booking, booking_id) is None:
            raise ApiError(404, "not_found", "Booking not found")

    prev_status = res.status
    res.status = "breakdown"

    bd = Breakdown(
        resource_id=res.id,
        booking_id=booking_id,
        note=note.strip(),
        reported_by=user.id,
    )
    db.add(bd)
    db.flush()

    now = now_utc()
    affected = db.scalars(
        select(Booking)
        .options(selectinload(Booking.farmer), selectinload(Booking.reservations))
        .where(
            Booking.status.in_(("confirmed", "in_progress")),
            Booking.end_at > now,
            Booking.reservations.any(
                (BookingResource.resource_id == res.id) & (BookingResource.active.is_(True))
            ),
        )
        .order_by(Booking.start_at.asc())
    ).all()

    affected_out: list[dict] = []
    reassigned_count = 0
    for b in affected:
        farmer: Farmer = b.farmer
        backup_name: str | None = None

        # Guaranteed Backup Machine Auto-Dispatch for upcoming confirmed bookings
        if b.status == "confirmed":
            broken_res_row = next(
                (br for br in b.reservations if br.resource_id == res.id and br.active),
                None,
            )
            if broken_res_row is not None and broken_res_row.period.lower and broken_res_row.period.upper:
                target_vid = farmer.village_id
                if b.field_id is not None:
                    fld = db.get(Field, b.field_id)
                    if fld is not None:
                        target_vid = fld.village_id
                backups, _, _ = find_free_resources_explained(
                    db,
                    required_kinds=[res.kind],
                    period_start=broken_res_row.period.lower,
                    period_end=broken_res_row.period.upper,
                    exclude_booking_id=b.id,
                    target_village_id=target_vid,
                )
                if backups:
                    backup = backups[0]
                    try:
                        with db.begin_nested():
                            broken_res_row.active = False
                            db.add(
                                BookingResource(
                                    booking_id=b.id,
                                    resource_id=backup.id,
                                    period=broken_res_row.period,
                                    active=True,
                                )
                            )
                            db.flush()
                        backup_name = backup.name
                        reassigned_count += 1
                    except IntegrityError:
                        backup_name = None

        if backup_name is not None:
            body = (
                f"नमस्ते {farmer.name}, आपकी बुकिंग #{b.id} के लिए बैकअप मशीन ({backup_name}) "
                f"अपने आप भेज दी गई है — आपका समय नहीं बदला है। — धरती एग्री रेंटल्स"
            )
            notif = queue_notification(
                db,
                kind="booking_changed",
                farmer=farmer,
                booking_id=b.id,
                body=body,
                template="backup_dispatched",
            )
        else:
            body = breakdown_delay_hindi(farmer, b, res.name)
            notif = queue_notification(
                db,
                kind="breakdown_delay",
                farmer=farmer,
                booking_id=b.id,
                body=body,
                template="breakdown_delay",
            )

        affected_out.append(
            {
                "booking_id": b.id,
                "farmer_id": farmer.id,
                "farmer_name": farmer.name,
                "phone": farmer.phone,
                "start_at": b.start_at,
                "notification_status": notif.status,
                "backup_assigned": backup_name,
            }
        )

    log_audit(
        db,
        action="breakdown_reported",
        entity="resource",
        entity_id=res.id,
        user_id=user.id,
        reason=note.strip(),
        before={"status": prev_status},
        after={
            "status": res.status,
            "breakdown_id": bd.id,
            "affected_count": len(affected_out),
            "reassigned_count": reassigned_count,
        },
    )
    db.commit()
    db.refresh(bd)
    return {
        "id": bd.id,
        "resource_id": res.id,
        "resource_name": res.name,
        "note": bd.note,
        "reported_at": bd.reported_at,
        "reassigned_count": reassigned_count,
        "affected_bookings": affected_out,
    }
