"""M0: the database itself refuses double booking of any resource (03_DATABASE.md)."""
import threading
from datetime import timedelta

import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from tests.factories import ist, make_booking, make_resource, reserve


def _clash(db: Session, booking, resource, **kw) -> bool:
    try:
        with db.begin_nested():
            reserve(db, booking, resource, **kw)
        return False
    except IntegrityError as exc:
        assert "no_overlap" in str(exc.orig)
        return True


def test_overlap_on_same_resource_is_rejected(db):
    tractor = make_resource(db, "tractor")
    a = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    b = make_booking(db, ist(2027, 6, 20, 8), ist(2027, 6, 20, 11))
    reserve(db, a, tractor)
    assert _clash(db, b, tractor)


def test_back_to_back_is_allowed(db):
    tractor = make_resource(db, "tractor")
    a = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    b = make_booking(db, ist(2027, 6, 20, 9), ist(2027, 6, 20, 12))
    reserve(db, a, tractor)
    assert not _clash(db, b, tractor)


def test_travel_time_causes_a_clash(db):
    tractor = make_resource(db, "tractor")
    a = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    b = make_booking(db, ist(2027, 6, 20, 9, 15), ist(2027, 6, 20, 12))
    reserve(db, a, tractor)
    # Without travel the jobs do not touch; 30 min travel before B starts at 08:45 and clashes.
    assert _clash(db, b, tractor, travel_minutes=30)
    assert not _clash(db, b, tractor, travel_minutes=15)


def test_other_resource_same_time_is_allowed(db):
    t1, t2 = make_resource(db, "tractor"), make_resource(db, "tractor")
    a = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    b = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    reserve(db, a, t1)
    assert not _clash(db, b, t2)


def test_one_clash_blocks_whole_booking_across_resources(db):
    tractor, drill, operator = (make_resource(db, "tractor"), make_resource(db, "implement", "seed_drill"),
                                make_resource(db, "operator"))
    a = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    for r in (tractor, drill, operator):
        reserve(db, a, r)
    b = make_booking(db, ist(2027, 6, 20, 7), ist(2027, 6, 20, 10))
    other_tractor = make_resource(db, "tractor")
    with pytest.raises(IntegrityError):
        with db.begin_nested():  # all rows of one booking in one transaction
            reserve(db, b, other_tractor)
            reserve(db, b, drill)  # drill is taken -> the whole booking fails
    assert db.execute(text("SELECT count(*) FROM booking_resources WHERE booking_id = :b"), {"b": b.id}).scalar() == 0


def test_cancelled_reservation_frees_the_slot(db):
    tractor = make_resource(db, "tractor")
    a = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    b = make_booking(db, ist(2027, 6, 20, 6), ist(2027, 6, 20, 9))
    row = reserve(db, a, tractor)
    row.active = False  # cancelling sets active = false
    db.flush()
    assert not _clash(db, b, tractor)
    # Re-activating the cancelled one now clashes.
    with pytest.raises(IntegrityError):
        with db.begin_nested():
            row.active = True
            db.flush()


@pytest.fixture
def committed_pair(engine):
    """Two bookings and one tractor, committed so two connections can race for it."""
    with Session(engine) as s:
        tractor = make_resource(s, "tractor")
        a = make_booking(s, ist(2027, 6, 21, 6), ist(2027, 6, 21, 9))
        b = make_booking(s, ist(2027, 6, 21, 7), ist(2027, 6, 21, 10))
        s.commit()
        ids = (tractor.id, a.id, b.id)
    yield ids
    with engine.begin() as conn:
        conn.execute(text("TRUNCATE booking_resources, bookings, fields, farmers, villages, district_units, "
                          "resources, users RESTART IDENTITY CASCADE"))


def test_two_simultaneous_reservations_exactly_one_wins(engine, committed_pair):
    tractor_id, a_id, b_id = committed_pair
    barrier = threading.Barrier(2)
    results: dict[int, str] = {}

    def attempt(booking_id: int) -> None:
        with engine.connect() as conn:
            trans = conn.begin()
            barrier.wait()
            try:
                conn.execute(text(
                    "INSERT INTO booking_resources (booking_id, resource_id, period) "
                    "SELECT id, :r, tstzrange(start_at, end_at, '[)') FROM bookings WHERE id = :b"
                ), {"r": tractor_id, "b": booking_id})
                trans.commit()
                results[booking_id] = "ok"
            except IntegrityError:
                trans.rollback()
                results[booking_id] = "clash"

    threads = [threading.Thread(target=attempt, args=(b,)) for b in (a_id, b_id)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=timedelta(seconds=20).total_seconds())
    assert sorted(results.values()) == ["clash", "ok"]
