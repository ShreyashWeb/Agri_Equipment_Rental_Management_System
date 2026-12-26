"""M0: CHECK constraints guard the money and meter rules even if code has a bug."""
from decimal import Decimal

import pytest
from sqlalchemy import text
from sqlalchemy.exc import DatabaseError, IntegrityError
from sqlalchemy.orm import Session

from app.models import Bill, JobRecord, Payment, Resource, ToolRental, User
from tests.factories import ist, make_booking, make_resource, make_user


def _rejected(db: Session, fn) -> bool:
    try:
        with db.begin_nested():
            fn()
            db.flush()
        return False
    except IntegrityError:
        return True


def test_end_meter_below_start_is_rejected(db):
    op = make_user(db, "operator")
    booking = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    job = JobRecord(booking_id=booking.id, operator_user_id=op.id, meter_start=Decimal("120.0"))
    db.add(job)
    db.flush()
    assert _rejected(db, lambda: setattr(job, "meter_end", Decimal("119.5")))
    assert not _rejected(db, lambda: setattr(job, "meter_end", Decimal("123.5")))


def test_waived_stuck_time_cannot_exceed_stuck_time(db):
    op = make_user(db, "operator")
    booking = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    job = JobRecord(booking_id=booking.id, operator_user_id=op.id, meter_start=Decimal("10.0"), stuck_minutes=20)
    db.add(job)
    db.flush()
    assert _rejected(db, lambda: setattr(job, "stuck_waived_minutes", 25))
    assert not _rejected(db, lambda: setattr(job, "stuck_waived_minutes", 20))


def test_bill_due_is_computed_and_overpayment_rejected(db):
    booking = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    bill = Bill(farmer_id=booking.farmer_id, booking_id=booking.id, total_paise=270000, paid_paise=100000,
                status="part_paid")
    db.add(bill)
    db.flush()
    db.refresh(bill)
    assert bill.due_paise == 170000
    assert _rejected(db, lambda: setattr(bill, "paid_paise", 270001))


def test_one_bill_per_booking(db):
    booking = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    db.add(Bill(farmer_id=booking.farmer_id, booking_id=booking.id, total_paise=1000))
    db.flush()
    assert _rejected(db, lambda: db.add(Bill(farmer_id=booking.farmer_id, booking_id=booking.id, total_paise=1)))


def test_invalid_role_is_rejected(db):
    assert _rejected(db, lambda: db.add(User(firebase_uid="x-admin", name="X", role="admin")))


def test_booking_must_end_after_start(db):
    with pytest.raises(IntegrityError):
        with db.begin_nested():
            make_booking(db, ist(2027, 6, 20, 9), ist(2027, 6, 20, 6))


def test_priority_change_needs_a_reason(db):
    booking = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    assert _rejected(db, lambda: setattr(booking, "priority", 5))
    assert not _rejected(db, lambda: (setattr(booking, "priority", 5),
                                      setattr(booking, "priority_reason", "Rain expected tomorrow")))


def test_operator_resource_needs_a_login(db):
    assert _rejected(db, lambda: db.add(Resource(type="operator", kind="operator", name="No Login")))


def _make_bill(db: Session) -> Bill:
    booking = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    bill = Bill(farmer_id=booking.farmer_id, booking_id=booking.id, total_paise=270000)
    db.add(bill)
    db.flush()
    return bill


def test_payment_cannot_be_edited_or_deleted(db):
    staff = make_user(db, "staff")
    bill = _make_bill(db)
    p = Payment(bill_id=bill.id, amount_paise=100000, mode="cash", by_user=staff.id)
    db.add(p)
    db.flush()

    with pytest.raises(DatabaseError) as upd:
        with db.begin_nested():
            db.execute(text("UPDATE payments SET amount_paise = 50000 WHERE id = :id"), {"id": p.id})
    assert "cannot be edited or deleted" in str(upd.value)

    with pytest.raises(DatabaseError) as dele:
        with db.begin_nested():
            db.execute(text("DELETE FROM payments WHERE id = :id"), {"id": p.id})
    assert "cannot be edited or deleted" in str(dele.value)


def test_payment_reversal_rules(db):
    staff = make_user(db, "staff")
    manager = make_user(db, "manager")
    bill = _make_bill(db)

    # Normal payment must be positive
    assert _rejected(db, lambda: db.add(Payment(bill_id=bill.id, amount_paise=0, mode="cash", by_user=staff.id)))
    assert _rejected(db, lambda: db.add(Payment(bill_id=bill.id, amount_paise=-100, mode="cash", by_user=staff.id)))

    p = Payment(bill_id=bill.id, amount_paise=100000, mode="upi", reference="UTR1", by_user=staff.id)
    db.add(p)
    db.flush()

    # Reversal must be negative and have a non-empty reason
    assert _rejected(db, lambda: db.add(
        Payment(bill_id=bill.id, amount_paise=100000, mode="upi", reverses_payment_id=p.id, reason="Oops", by_user=manager.id)
    ))
    assert _rejected(db, lambda: db.add(
        Payment(bill_id=bill.id, amount_paise=-100000, mode="upi", reverses_payment_id=p.id, reason="   ", by_user=manager.id)
    ))
    assert _rejected(db, lambda: db.add(
        Payment(bill_id=bill.id, amount_paise=-100000, mode="upi", reverses_payment_id=p.id, by_user=manager.id)
    ))

    # Valid reversal succeeds
    rev = Payment(
        bill_id=bill.id, amount_paise=-100000, mode="upi",
        reverses_payment_id=p.id, reason="Duplicate UPI entry", by_user=manager.id,
    )
    db.add(rev)
    db.flush()

    # Reversing the same payment twice is rejected
    assert _rejected(db, lambda: db.add(
        Payment(bill_id=bill.id, amount_paise=-100000, mode="upi",
                reverses_payment_id=p.id, reason="Second reversal", by_user=manager.id)
    ))


def test_tool_deposit_held_separately_until_checkin(db):
    staff = make_user(db, "staff")
    sprayer = make_resource(db, "tool", "sprayer")
    booking = make_booking(db, ist(2027, 6, 20, 8), ist(2027, 6, 22, 8), service="small_tool")

    # At check-out: deposit is held, no bill exists, applied/refund must be 0
    rental = ToolRental(
        booking_id=booking.id, resource_id=sprayer.id,
        out_at=ist(2027, 6, 20, 8), due_at=ist(2027, 6, 22, 8),
        condition_out="good", deposit_paise=100000, deposit_mode="cash", by_user_out=staff.id,
    )
    db.add(rental)
    db.flush()
    assert rental.deposit_status == "held"
    assert rental.deposit_applied_paise == 0 and rental.refund_paise == 0 and rental.settled_at is None

    # Cannot apply or refund deposit before check-in
    assert _rejected(db, lambda: setattr(rental, "deposit_applied_paise", 60000))
    db.refresh(rental)
    assert _rejected(db, lambda: setattr(rental, "refund_paise", 40000))
    db.refresh(rental)
    assert _rejected(db, lambda: setattr(rental, "deposit_status", "settled"))
    db.refresh(rental)

    # At check-in: must settle and account for the full deposit (applied + refund == deposit)
    checkin_time = ist(2027, 6, 22, 8)
    assert _rejected(db, lambda: setattr(rental, "in_at", checkin_time))  # still 'held'
    db.refresh(rental)
    assert _rejected(db, lambda: (
        setattr(rental, "in_at", checkin_time),
        setattr(rental, "deposit_status", "settled"),
        setattr(rental, "settled_at", checkin_time),
        setattr(rental, "deposit_applied_paise", 60000),
        setattr(rental, "refund_paise", 30000),  # 60k + 30k != 100k
    ))
    db.refresh(rental)

    # Valid settlement at check-in succeeds
    rental.in_at = checkin_time
    rental.condition_in = "good"
    rental.deposit_status = "settled"
    rental.settled_at = checkin_time
    rental.deposit_applied_paise = 60000
    rental.refund_paise = 40000
    rental.by_user_in = staff.id
    db.flush()
