"""Billing, due reminders, and append-only payment recording & reversals."""
from datetime import datetime

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.errors import ApiError
from app.models.booking import Booking
from app.models.core import Farmer, User
from app.models.money import Bill, Payment
from app.models.work import JobRecord
from app.services.audit import log_audit
from app.services.notifications import due_reminder_hindi, queue_notification
from app.timeutil import ist_iso


def list_bills(db: Session, *, status: str | None = None) -> list[dict]:
    stmt = (
        select(Bill, Farmer, Booking.service)
        .join(Farmer, Farmer.id == Bill.farmer_id)
        .join(Booking, Booking.id == Bill.booking_id)
        .options(selectinload(Farmer.village))
        .order_by(Bill.created_at.desc(), Bill.id.desc())
    )
    if status:
        stmt = stmt.where(Bill.status == status)
    rows = db.execute(stmt).all()
    return [
        {
            "id": bill.id,
            "booking_id": bill.booking_id,
            "farmer_id": bill.farmer_id,
            "farmer": farmer.name,
            "farmer_phone": farmer.phone,
            "village": farmer.village.name if farmer.village else None,
            "service": service_code,
            "date": ist_iso(bill.created_at)[:10],
            "total_paise": bill.total_paise,
            "paid_paise": bill.paid_paise,
            "due_paise": bill.due_paise,
            "status": bill.status,
            "created_at": bill.created_at,
        }
        for bill, farmer, service_code in rows
    ]


def get_bill_detail(db: Session, *, bill_id: int) -> dict:
    bill = db.scalar(
        select(Bill)
        .options(selectinload(Bill.lines), selectinload(Bill.payments))
        .where(Bill.id == bill_id)
    )
    if bill is None:
        raise ApiError(404, "not_found", "Bill not found")

    farmer = db.scalar(select(Farmer).options(selectinload(Farmer.village)).where(Farmer.id == bill.farmer_id))
    assert farmer is not None
    booking = db.get(Booking, bill.booking_id)
    job = db.scalar(select(JobRecord).where(JobRecord.booking_id == bill.booking_id))

    return {
        "id": bill.id,
        "booking_id": bill.booking_id,
        "farmer_id": bill.farmer_id,
        "farmer": farmer.name,
        "farmer_phone": farmer.phone,
        "village": farmer.village.name if farmer.village else None,
        "service": booking.service if booking else "seed_drill",
        "date": ist_iso(bill.created_at)[:10],
        "stuck_minutes": job.stuck_minutes if job else 0,
        "stuck_waived_minutes": job.stuck_waived_minutes if job else 0,
        "lines": [
            {
                "text": line.text,
                "qty": float(line.qty) if line.qty is not None else None,
                "unit": line.unit,
                "rate_paise": line.rate_paise,
                "amount_paise": line.amount_paise,
            }
            for line in bill.lines
        ],
        "payments": [
            {
                "id": p.id,
                "bill_id": p.bill_id,
                "amount_paise": p.amount_paise,
                "mode": p.mode,
                "reference": p.reference,
                "reverses_payment_id": p.reverses_payment_id,
                "reason": p.reason,
                "received_at": p.received_at,
            }
            for p in sorted(bill.payments, key=lambda x: (x.received_at, x.id))
        ],
        "total_paise": bill.total_paise,
        "paid_paise": bill.paid_paise,
        "due_paise": bill.due_paise,
        "status": bill.status,
        "created_at": bill.created_at,
    }


def send_due_reminder(db: Session, *, bill_id: int) -> dict:
    bill = db.get(Bill, bill_id)
    if bill is None:
        raise ApiError(404, "not_found", "Bill not found")
    if bill.due_paise <= 0:
        raise ApiError(400, "bad_request", "Bill is already paid in full")

    farmer = db.get(Farmer, bill.farmer_id)
    assert farmer is not None
    body = due_reminder_hindi(farmer, bill.id, bill.due_paise)
    notif = queue_notification(
        db,
        kind="due_reminder",
        farmer=farmer,
        booking_id=bill.booking_id,
        bill_id=bill.id,
        body=body,
        template="due_reminder",
    )
    db.commit()
    return {
        "notification_id": notif.id,
        "bill_id": bill.id,
        "status": notif.status,
        "body": notif.body,
    }


def list_payments(
    db: Session,
    *,
    bill_id: int | None = None,
    date_from: datetime | None = None,
    date_to: datetime | None = None,
) -> list[Payment]:
    stmt = select(Payment).order_by(Payment.received_at.desc(), Payment.id.desc())
    if bill_id is not None:
        stmt = stmt.where(Payment.bill_id == bill_id)
    if date_from is not None:
        stmt = stmt.where(Payment.received_at >= date_from)
    if date_to is not None:
        stmt = stmt.where(Payment.received_at <= date_to)
    return list(db.scalars(stmt.limit(200)).all())


def record_payment(
    db: Session,
    *,
    bill_id: int,
    amount_paise: int,
    mode: str,
    reference: str | None,
    user: User,
) -> dict:
    bill = db.scalar(select(Bill).where(Bill.id == bill_id).with_for_update())
    if bill is None:
        raise ApiError(404, "not_found", "Bill not found")
    if amount_paise <= 0:
        raise ApiError(400, "bad_request", "Payment amount must be positive")
    if amount_paise > bill.due_paise:
        raise ApiError(400, "bad_request", "Payment exceeds remaining balance")

    before = {"paid_paise": bill.paid_paise, "status": bill.status}
    payment = Payment(
        bill_id=bill.id,
        amount_paise=amount_paise,
        mode=mode,
        reference=reference.strip() if reference else None,
        by_user=user.id,
    )
    db.add(payment)
    bill.paid_paise += amount_paise
    bill.status = "paid" if bill.paid_paise == bill.total_paise else "part_paid"
    db.flush()

    log_audit(
        db,
        action="payment_recorded",
        entity="payment",
        entity_id=payment.id,
        user_id=user.id,
        before=before,
        after={
            "bill_id": bill.id,
            "amount_paise": payment.amount_paise,
            "mode": payment.mode,
            "paid_paise": bill.paid_paise,
            "status": bill.status,
        },
    )
    db.commit()
    db.refresh(bill)
    db.refresh(payment)
    return {
        "id": payment.id,
        "bill_id": payment.bill_id,
        "amount_paise": payment.amount_paise,
        "mode": payment.mode,
        "reference": payment.reference,
        "reverses_payment_id": payment.reverses_payment_id,
        "reason": payment.reason,
        "received_at": payment.received_at,
        "bill_status": bill.status,
        "due_paise": bill.due_paise,
    }


def reverse_payment(db: Session, *, payment_id: int, reason: str, user: User) -> dict:
    clean_reason = reason.strip()
    if not clean_reason:
        raise ApiError(400, "bad_request", "reason is required to reverse a payment")

    orig = db.get(Payment, payment_id)
    if orig is None:
        raise ApiError(404, "not_found", "Payment not found")
    if orig.reverses_payment_id is not None:
        raise ApiError(400, "bad_request", "Cannot reverse a reversal entry")

    already = db.scalar(select(Payment).where(Payment.reverses_payment_id == orig.id))
    if already is not None:
        raise ApiError(409, "conflict", "This payment has already been reversed")

    bill = db.scalar(select(Bill).where(Bill.id == orig.bill_id).with_for_update())
    assert bill is not None
    if bill.paid_paise < orig.amount_paise:
        raise ApiError(400, "bad_request", "Reversal would make paid amount negative")

    before = {"paid_paise": bill.paid_paise, "status": bill.status}
    rev = Payment(
        bill_id=orig.bill_id,
        amount_paise=-orig.amount_paise,
        mode=orig.mode,
        reference=orig.reference,
        reverses_payment_id=orig.id,
        reason=clean_reason,
        by_user=user.id,
    )
    db.add(rev)
    bill.paid_paise -= orig.amount_paise
    bill.status = "paid" if bill.paid_paise == bill.total_paise else ("part_paid" if bill.paid_paise > 0 else "unpaid")
    db.flush()

    log_audit(
        db,
        action="payment_reversed",
        entity="payment",
        entity_id=rev.id,
        user_id=user.id,
        reason=clean_reason,
        before=before,
        after={
            "bill_id": bill.id,
            "reverses_payment_id": orig.id,
            "amount_paise": rev.amount_paise,
            "paid_paise": bill.paid_paise,
            "status": bill.status,
        },
    )
    db.commit()
    db.refresh(bill)
    db.refresh(rev)
    return {
        "id": rev.id,
        "bill_id": rev.bill_id,
        "amount_paise": rev.amount_paise,
        "mode": rev.mode,
        "reference": rev.reference,
        "reverses_payment_id": rev.reverses_payment_id,
        "reason": rev.reason,
        "received_at": rev.received_at,
        "bill_status": bill.status,
        "due_paise": bill.due_paise,
    }
