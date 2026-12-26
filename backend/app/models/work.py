"""Field work, diesel, tool rentals and maintenance."""
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, CheckConstraint, ForeignKey, Integer, Numeric, Text, text
from sqlalchemy.orm import Mapped, mapped_column

from app.db import Base
from app.models._common import now_ts, one_of, tstz
from app.models.enums import DEPOSIT_MODES, DEPOSIT_STATUSES


class JobRecord(Base):
    __tablename__ = "job_records"
    __table_args__ = (
        CheckConstraint("meter_start >= 0", name="meter_start_not_negative"),
        CheckConstraint("meter_end IS NULL OR meter_end >= meter_start", name="meter_end_not_below_start"),
        CheckConstraint("acres_done IS NULL OR acres_done >= 0", name="acres_not_negative"),
        CheckConstraint("stuck_minutes >= 0", name="stuck_not_negative"),
        CheckConstraint(
            "stuck_waived_minutes >= 0 AND stuck_waived_minutes <= stuck_minutes", name="waive_within_stuck"
        ),
        CheckConstraint("start_lat IS NULL OR (start_lat >= -90 AND start_lat <= 90)", name="start_lat_valid"),
        CheckConstraint("start_lng IS NULL OR (start_lng >= -180 AND start_lng <= 180)", name="start_lng_valid"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), unique=True)
    operator_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    meter_start: Mapped[Decimal] = mapped_column(Numeric(8, 1))
    meter_end: Mapped[Decimal | None] = mapped_column(Numeric(8, 1))
    acres_done: Mapped[Decimal | None] = mapped_column(Numeric(7, 2))
    stuck_minutes: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    stuck_waived_minutes: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    stuck_waived_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))  # reason is in audit_log
    stuck_waived_at: Mapped[datetime | None] = tstz()
    photo_url: Mapped[str | None] = mapped_column(Text)
    start_photo_url: Mapped[str | None] = mapped_column(Text)
    start_lat: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    start_lng: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    start_location_at: Mapped[datetime | None] = tstz()
    started_at: Mapped[datetime] = now_ts()
    completed_at: Mapped[datetime | None] = tstz()
    confirmed_at: Mapped[datetime | None] = tstz()
    confirmed_by_name: Mapped[str | None] = mapped_column(Text)


class DieselLog(Base):
    __tablename__ = "diesel_logs"
    __table_args__ = (
        CheckConstraint("litres > 0", name="litres_positive"),
        CheckConstraint("amount_paise >= 0", name="amount_not_negative"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    litres: Mapped[Decimal] = mapped_column(Numeric(6, 2))
    amount_paise: Mapped[int] = mapped_column(Integer)
    filled_at: Mapped[datetime] = now_ts()
    by_user: Mapped[int] = mapped_column(ForeignKey("users.id"))


class ToolRental(Base):
    """Tool deposits are held separately from dues until check-in, then settled into
    deposit_applied_paise (recorded as a payment on the bill) + refund_paise."""
    __tablename__ = "tool_rentals"
    __table_args__ = (
        one_of("deposit_mode", DEPOSIT_MODES),
        one_of("deposit_status", DEPOSIT_STATUSES),
        CheckConstraint("due_at > out_at", name="due_after_out"),
        CheckConstraint("in_at IS NULL OR in_at >= out_at", name="in_after_out"),
        CheckConstraint(
            "deposit_paise >= 0 AND damage_paise >= 0 AND late_fee_paise >= 0 "
            "AND deposit_applied_paise >= 0 AND refund_paise >= 0",
            name="money_not_negative",
        ),
        CheckConstraint("late_days >= 0", name="late_days_not_negative"),
        CheckConstraint(
            "(in_at IS NULL AND deposit_status = 'held' AND deposit_applied_paise = 0 "
            "AND refund_paise = 0 AND settled_at IS NULL) OR "
            "(in_at IS NOT NULL AND deposit_status = 'settled' AND settled_at IS NOT NULL "
            "AND deposit_applied_paise + refund_paise = deposit_paise)",
            name="deposit_settled_on_checkin",
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), unique=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"))
    out_at: Mapped[datetime] = tstz(nullable=False)
    due_at: Mapped[datetime] = tstz(nullable=False)
    in_at: Mapped[datetime | None] = tstz()
    condition_out: Mapped[str] = mapped_column(Text)
    condition_in: Mapped[str | None] = mapped_column(Text)
    deposit_paise: Mapped[int] = mapped_column(Integer)
    deposit_mode: Mapped[str] = mapped_column(Text)
    deposit_status: Mapped[str] = mapped_column(Text, server_default=text("'held'"), index=True)
    deposit_applied_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    damage_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    late_days: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    late_fee_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    refund_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    settled_at: Mapped[datetime | None] = tstz()
    by_user_out: Mapped[int] = mapped_column(ForeignKey("users.id"))
    by_user_in: Mapped[int | None] = mapped_column(ForeignKey("users.id"))


class Breakdown(Base):
    __tablename__ = "breakdowns"
    __table_args__ = (
        CheckConstraint("repair_cost_paise IS NULL OR repair_cost_paise >= 0", name="cost_not_negative"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    booking_id: Mapped[int | None] = mapped_column(ForeignKey("bookings.id"))
    note: Mapped[str] = mapped_column(Text)
    reported_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    reported_at: Mapped[datetime] = now_ts()
    resolved_at: Mapped[datetime | None] = tstz()
    repair_cost_paise: Mapped[int | None] = mapped_column(Integer)


class ServiceLog(Base):
    __tablename__ = "service_logs"
    __table_args__ = (CheckConstraint("cost_paise >= 0", name="cost_not_negative"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    engine_hours_at: Mapped[Decimal] = mapped_column(Numeric(8, 1))
    cost_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    note: Mapped[str | None] = mapped_column(Text)
    serviced_at: Mapped[datetime] = now_ts()


class SparePart(Base):
    __tablename__ = "spare_parts"
    __table_args__ = (CheckConstraint("qty >= 0 AND min_qty >= 0 AND unit_cost_paise >= 0", name="not_negative"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True)
    qty: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    min_qty: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    unit_cost_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
