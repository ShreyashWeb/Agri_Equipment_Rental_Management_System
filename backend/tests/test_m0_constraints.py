"""M0: CHECK constraints guard the money and meter rules even if code has a bug."""
from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models import Bill, JobRecord, Resource, User
from tests.factories import ist, make_booking, make_user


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
