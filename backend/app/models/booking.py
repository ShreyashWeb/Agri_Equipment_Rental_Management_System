"""Bookings and the resources they reserve. Double booking is blocked by the database."""
from datetime import datetime
from decimal import Decimal

from sqlalchemy import BigInteger, Boolean, CheckConstraint, ForeignKey, Integer, Numeric, Text, text
from sqlalchemy.dialects.postgresql import TSTZRANGE, ExcludeConstraint, Range
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models._common import now_ts, one_of, tstz
from app.models.core import Farmer, Field, Resource, User
from app.models.enums import BOOKING_CHANNELS, BOOKING_STATUSES


class Booking(Base):
    __tablename__ = "bookings"
    __table_args__ = (
        one_of("status", BOOKING_STATUSES),
        one_of("channel", BOOKING_CHANNELS),
        CheckConstraint("tool_kind IS NULL OR tool_kind IN ('sprayer', 'water_pump')", name="tool_kind_valid"),
        CheckConstraint("end_at > start_at", name="end_after_start"),
        CheckConstraint("travel_minutes >= 0", name="travel_not_negative"),
        CheckConstraint("hours IS NULL OR hours > 0", name="hours_positive"),
        CheckConstraint("days IS NULL OR days > 0", name="days_positive"),
        CheckConstraint("rate_paise >= 0 AND estimate_paise >= 0", name="money_not_negative"),
        CheckConstraint("service = 'small_tool' OR field_id IS NOT NULL", name="field_required"),
        CheckConstraint("priority_reason IS NOT NULL OR priority = 0", name="priority_needs_reason"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"), index=True)
    field_id: Mapped[int | None] = mapped_column(ForeignKey("fields.id"))
    service: Mapped[str] = mapped_column(ForeignKey("services.code"))
    channel: Mapped[str] = mapped_column(Text, server_default=text("'web'"))
    requested_at: Mapped[datetime] = now_ts()       # queue order: first come, first served
    start_at: Mapped[datetime] = tstz(nullable=False)
    end_at: Mapped[datetime] = tstz(nullable=False)
    travel_minutes: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    hours: Mapped[Decimal | None] = mapped_column(Numeric(5, 1))          # rotavator plan
    days: Mapped[int | None] = mapped_column(Integer)                     # small tools
    tool_kind: Mapped[str | None] = mapped_column(Text)
    acres_planned: Mapped[Decimal | None] = mapped_column(Numeric(7, 2))
    rate_paise: Mapped[int] = mapped_column(Integer)                      # frozen at booking (group rate applied)
    estimate_paise: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(Text, server_default=text("'confirmed'"), index=True)
    priority: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    priority_reason: Mapped[str | None] = mapped_column(Text)
    cancel_reason: Mapped[str | None] = mapped_column(Text)
    created_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = now_ts()
    updated_at: Mapped[datetime] = now_ts()

    farmer: Mapped[Farmer] = relationship()
    field: Mapped[Field | None] = relationship()
    creator: Mapped[User | None] = relationship()
    reservations: Mapped[list["BookingResource"]] = relationship(back_populates="booking")


class BookingResource(Base):
    """One row per reserved resource. period includes travel time before the job."""
    __tablename__ = "booking_resources"
    __table_args__ = (
        ExcludeConstraint(
            ("resource_id", "="),
            ("period", "&&"),
            name="no_overlap",
            using="gist",
            where=text("active"),
        ),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id", ondelete="CASCADE"), index=True)
    resource_id: Mapped[int] = mapped_column(ForeignKey("resources.id"), index=True)
    period: Mapped[Range[datetime]] = mapped_column(TSTZRANGE)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))  # cancelling sets false

    booking: Mapped[Booking] = relationship(back_populates="reservations")
    resource: Mapped[Resource] = relationship()
