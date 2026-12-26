"""Small tool rentals: check-out holds deposit separately; check-in settles deposit and creates bill."""
from datetime import datetime, timedelta
from decimal import Decimal
import math

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.errors import ApiError
from app.models.booking import Booking, BookingResource
from app.models.core import Service, User
from app.models.money import Bill, BillLine, Payment
from app.models.work import ToolRental
from app.timeutil import now_utc

LATE_FEE_PER_DAY_PAISE = 30000  # Rs 300 / late day (B7)


def checkout_tool(
    db: Session, *, booking_id: int, condition_out: str, deposit_mode: str, user: User
) -> dict:
    booking = db.scalar(
        select(Booking)
        .options(selectinload(Booking.reservations).selectinload(BookingResource.resource))
        .where(Booking.id == booking_id)
    )
    if booking is None:
        raise ApiError(404, "not_found", "Booking not found")
    if booking.service != "small_tool":
        raise ApiError(400, "bad_request", "Booking is not a small tool rental")
    if booking.status != "confirmed":
        raise ApiError(400, "bad_request", f"Cannot check out a booking in status {booking.status!r}")
    if db.scalar(select(ToolRental).where(ToolRental.booking_id == booking.id)) is not None:
        raise ApiError(409, "conflict", "Tool is already checked out")

    tool_link = next((r for r in booking.reservations if r.active and r.resource.type == "tool"), None)
    if tool_link is None:
        raise ApiError(400, "bad_request", "No tool resource is reserved for this booking")

    service = db.get(Service, "small_tool")
    assert service is not None
    days = booking.days or 1
    out_at = now_utc()
    due_at = out_at + timedelta(days=days)

    rental = ToolRental(
        booking_id=booking.id,
        resource_id=tool_link.resource_id,
        out_at=out_at,
        due_at=due_at,
        condition_out=condition_out.strip(),
        deposit_paise=service.deposit_paise,  # backend-computed, never from client
        deposit_mode=deposit_mode,
        deposit_status="held",
        deposit_applied_paise=0,
        refund_paise=0,
        settled_at=None,
        by_user_out=user.id,
    )
    booking.status = "in_progress"
    booking.updated_at = out_at
    db.add(rental)
    db.commit()
    db.refresh(rental)

    return {
        "booking_id": booking.id,
        "resource_name": tool_link.resource.name,
        "out_at": rental.out_at,
        "due_at": rental.due_at,
        "deposit_paise": rental.deposit_paise,
        "deposit_status": rental.deposit_status,
    }


def checkin_tool(
    db: Session,
    *,
    booking_id: int,
    condition_in: str,
    damage_paise: int,
    returned_at: datetime | None,
    user: User,
) -> dict:
    booking = db.get(Booking, booking_id)
    if booking is None:
        raise ApiError(404, "not_found", "Booking not found")
    rental = db.scalar(select(ToolRental).where(ToolRental.booking_id == booking.id).with_for_update())
    if rental is None:
        raise ApiError(400, "bad_request", "Tool has not been checked out")
    if rental.in_at is not None:
        raise ApiError(409, "conflict", "Tool is already checked in")

    in_at = returned_at or now_utc()
    if in_at < rental.out_at:
        raise ApiError(400, "bad_request", "Return time cannot be earlier than check-out time")

    late_days = 0
    if in_at > rental.due_at:
        late_seconds = (in_at - rental.due_at).total_seconds()
        late_days = max(1, math.ceil(late_seconds / 86400.0))

    days = booking.days or 1
    rental_paise = days * booking.rate_paise
    late_fee_paise = late_days * LATE_FEE_PER_DAY_PAISE
    total_paise = rental_paise + late_fee_paise + damage_paise

    # Settle deposit against the bill; refund never goes below 0 (excess becomes due_paise).
    deposit_applied_paise = min(rental.deposit_paise, total_paise)
    refund_paise = rental.deposit_paise - deposit_applied_paise
    due_paise = total_paise - deposit_applied_paise

    rental.in_at = in_at
    rental.condition_in = condition_in.strip()
    rental.damage_paise = damage_paise
    rental.late_days = late_days
    rental.late_fee_paise = late_fee_paise
    rental.deposit_status = "settled"
    rental.deposit_applied_paise = deposit_applied_paise
    rental.refund_paise = refund_paise
    rental.settled_at = in_at
    rental.by_user_in = user.id

    booking.status = "completed"
    booking.updated_at = in_at

    bill_status = "paid" if due_paise == 0 else ("part_paid" if deposit_applied_paise > 0 else "unpaid")
    bill = Bill(
        farmer_id=booking.farmer_id,
        booking_id=booking.id,
        total_paise=total_paise,
        paid_paise=deposit_applied_paise,
        status=bill_status,
    )
    db.add(bill)
    db.flush()

    lines = [
        BillLine(
            bill_id=bill.id,
            text=f"Tool rental ({booking.tool_kind or 'small_tool'}), {days} day(s)",
            qty=Decimal(days),
            unit="day",
            rate_paise=booking.rate_paise,
            amount_paise=rental_paise,
            sort=0,
        )
    ]
    if late_days > 0:
        lines.append(
            BillLine(
                bill_id=bill.id,
                text=f"Late return, {late_days} day(s)",
                qty=Decimal(late_days),
                unit="day",
                rate_paise=LATE_FEE_PER_DAY_PAISE,
                amount_paise=late_fee_paise,
                sort=1,
            )
        )
    if damage_paise > 0:
        lines.append(
            BillLine(
                bill_id=bill.id,
                text=f"Damage charge: {condition_in.strip()}",
                qty=Decimal(1),
                unit="item",
                rate_paise=damage_paise,
                amount_paise=damage_paise,
                sort=2,
            )
        )
    db.add_all(lines)

    if deposit_applied_paise > 0:
        db.add(
            Payment(
                bill_id=bill.id,
                amount_paise=deposit_applied_paise,
                mode="deposit",
                reference=f"tool_rental:{rental.id}",
                by_user=user.id,
            )
        )

    db.commit()
    db.refresh(bill)
    return {
        "booking_id": booking.id,
        "in_at": rental.in_at,
        "late_days": rental.late_days,
        "late_fee_paise": rental.late_fee_paise,
        "damage_paise": rental.damage_paise,
        "deposit_paise": rental.deposit_paise,
        "deposit_status": rental.deposit_status,
        "deposit_applied_paise": rental.deposit_applied_paise,
        "refund_paise": rental.refund_paise,
        "bill_id": bill.id,
        "total_paise": bill.total_paise,
        "due_paise": bill.due_paise,
    }
