"""Reference data and people: users, villages, services, farmers, fields, resources."""
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    ARRAY, BigInteger, Boolean, CheckConstraint, ForeignKey, Integer, Numeric, Text, UniqueConstraint, text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models._common import now_ts, one_of, tstz
from app.models.enums import (
    AREA_UNITS, RESOURCE_KINDS, RESOURCE_STATUSES, RESOURCE_TYPES, ROLES, SERVICE_CODES, SERVICE_UNITS,
)


class User(Base):
    __tablename__ = "users"
    __table_args__ = (one_of("role", ROLES),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    firebase_uid: Mapped[str] = mapped_column(Text, unique=True)
    name: Mapped[str] = mapped_column(Text)
    email: Mapped[str | None] = mapped_column(Text)
    role: Mapped[str] = mapped_column(Text)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))
    created_at: Mapped[datetime] = now_ts()


class DistrictUnit(Base):
    """Bigha size differs by district; the factor is editable (seed value is sample data)."""
    __tablename__ = "district_units"
    __table_args__ = (CheckConstraint("acres_per_bigha > 0", name="factor_positive"),)

    district: Mapped[str] = mapped_column(Text, primary_key=True)
    acres_per_bigha: Mapped[Decimal] = mapped_column(Numeric(6, 4))


class Village(Base):
    __tablename__ = "villages"
    __table_args__ = (UniqueConstraint("name", "district", name="uq_villages_name_district"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    district: Mapped[str] = mapped_column(ForeignKey("district_units.district"))
    lat: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    lng: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    travel_minutes: Mapped[int | None] = mapped_column(Integer)  # cached travel time from the depot


class Service(Base):
    __tablename__ = "services"
    __table_args__ = (
        one_of("code", SERVICE_CODES),
        one_of("unit", SERVICE_UNITS),
        CheckConstraint("rate_paise >= 0", name="rate_not_negative"),
        CheckConstraint("deposit_paise >= 0", name="deposit_not_negative"),
        CheckConstraint("acres_per_hour IS NULL OR acres_per_hour > 0", name="speed_positive"),
    )

    code: Mapped[str] = mapped_column(Text, primary_key=True)
    name_en: Mapped[str] = mapped_column(Text)
    name_hi: Mapped[str] = mapped_column(Text)
    unit: Mapped[str] = mapped_column(Text)
    rate_paise: Mapped[int] = mapped_column(Integer)
    deposit_paise: Mapped[int] = mapped_column(Integer, server_default=text("0"))
    acres_per_hour: Mapped[Decimal | None] = mapped_column(Numeric(4, 2))
    required_kinds: Mapped[list[str]] = mapped_column(ARRAY(Text), server_default=text("'{}'"))
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))


class FarmerGroup(Base):
    __tablename__ = "farmer_groups"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text, unique=True)
    active: Mapped[bool] = mapped_column(Boolean, server_default=text("true"))

    rates: Mapped[list["GroupRate"]] = relationship(back_populates="group")


class GroupRate(Base):
    """Agreed group rate; overrides services.rate_paise."""
    __tablename__ = "group_rates"
    __table_args__ = (CheckConstraint("rate_paise >= 0", name="rate_not_negative"),)

    group_id: Mapped[int] = mapped_column(ForeignKey("farmer_groups.id", ondelete="CASCADE"), primary_key=True)
    service: Mapped[str] = mapped_column(ForeignKey("services.code"), primary_key=True)
    rate_paise: Mapped[int] = mapped_column(Integer)

    group: Mapped[FarmerGroup] = relationship(back_populates="rates")


class Farmer(Base):
    __tablename__ = "farmers"
    __table_args__ = (
        CheckConstraint("phone ~ '^[0-9]{10}$'", name="phone_10_digits"),
        CheckConstraint("whatsapp_number IS NULL OR whatsapp_number ~ '^[0-9]{11,15}$'", name="wa_digits"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    name: Mapped[str] = mapped_column(Text)
    phone: Mapped[str] = mapped_column(Text, unique=True)
    whatsapp_number: Mapped[str | None] = mapped_column(Text, unique=True)  # e.g. 919000000001
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"), index=True)
    group_id: Mapped[int | None] = mapped_column(ForeignKey("farmer_groups.id"))
    created_at: Mapped[datetime] = now_ts()

    village: Mapped[Village] = relationship()
    fields: Mapped[list["Field"]] = relationship(back_populates="farmer")


class Field(Base):
    __tablename__ = "fields"
    __table_args__ = (
        CheckConstraint("area_acres > 0", name="area_positive"),
        one_of("entered_unit", AREA_UNITS),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"), index=True)
    village_id: Mapped[int] = mapped_column(ForeignKey("villages.id"))
    label: Mapped[str] = mapped_column(Text)
    area_acres: Mapped[Decimal] = mapped_column(Numeric(7, 2))   # saved once, in acres
    entered_area: Mapped[Decimal] = mapped_column(Numeric(7, 2))  # what the farmer said
    entered_unit: Mapped[str] = mapped_column(Text)
    crop: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = now_ts()

    farmer: Mapped[Farmer] = relationship(back_populates="fields")
    village: Mapped[Village] = relationship()


class Resource(Base):
    __tablename__ = "resources"
    __table_args__ = (
        one_of("type", RESOURCE_TYPES),
        one_of("kind", RESOURCE_KINDS),
        one_of("status", RESOURCE_STATUSES),
        CheckConstraint("engine_hours >= 0", name="engine_hours_not_negative"),
        CheckConstraint("(type = 'operator') = (user_id IS NOT NULL)", name="operator_has_user"),
        CheckConstraint("last_lat IS NULL OR (last_lat >= -90 AND last_lat <= 90)", name="last_lat_valid"),
        CheckConstraint("last_lng IS NULL OR (last_lng >= -180 AND last_lng <= 180)", name="last_lng_valid"),
        CheckConstraint(
            "last_location_stage IS NULL OR last_location_stage IN ('arriving', 'at_start')",
            name="last_location_stage_valid",
        ),
        CheckConstraint("owner_type IN ('company', 'partner')", name="owner_type_valid"),
        CheckConstraint("lease_mode IN ('full_service', 'dry_lease')", name="lease_mode_valid"),
        CheckConstraint("partner_share_pct >= 0 AND partner_share_pct <= 100", name="partner_share_valid"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    type: Mapped[str] = mapped_column(Text)
    kind: Mapped[str] = mapped_column(Text)
    name: Mapped[str] = mapped_column(Text, unique=True)
    status: Mapped[str] = mapped_column(Text, server_default=text("'available'"))
    engine_hours: Mapped[Decimal] = mapped_column(Numeric(8, 1), server_default=text("0"))
    next_service_hours: Mapped[Decimal | None] = mapped_column(Numeric(8, 1))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), unique=True)  # operator's login
    last_lat: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    last_lng: Mapped[Decimal | None] = mapped_column(Numeric(9, 6))
    last_location_at: Mapped[datetime | None] = tstz()
    last_location_stage: Mapped[str | None] = mapped_column(Text)
    last_location_booking_id: Mapped[int | None] = mapped_column(BigInteger)
    owner_type: Mapped[str] = mapped_column(Text, server_default=text("'company'"))
    partner_name: Mapped[str | None] = mapped_column(Text)
    partner_share_pct: Mapped[Decimal] = mapped_column(Numeric(5, 2), server_default=text("0"))
    lease_mode: Mapped[str] = mapped_column(Text, server_default=text("'full_service'"))

    user: Mapped[User | None] = relationship()
