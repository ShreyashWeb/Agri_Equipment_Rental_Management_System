"""Backend-only pricing, duration, and resource requirement calculations."""
from dataclasses import dataclass
from datetime import datetime, timedelta
from decimal import Decimal, ROUND_HALF_UP
import math

from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models.core import Farmer, Field, GroupRate, Service, Village
from app.models.enums import TOOL_KINDS
from app.services.travel import get_travel_minutes


def round_paise(amount: Decimal) -> int:
    return int(amount.quantize(Decimal("1"), rounding=ROUND_HALF_UP))


def resolve_rate_paise(db: Session, service: Service, group_id: int | None) -> int:
    """Group rate overrides the standard service rate (04_API.md)."""
    if group_id is not None:
        gr = db.get(GroupRate, (group_id, service.code))
        if gr is not None:
            return gr.rate_paise
    return service.rate_paise


@dataclass(frozen=True)
class BookingPlan:
    service: Service
    rate_paise: int
    estimate_paise: int
    start_at: datetime
    end_at: datetime
    duration_minutes: int
    travel_minutes: int
    required_kinds: list[str]
    hours: Decimal | None
    days: int | None
    tool_kind: str | None
    acres_planned: Decimal | None


def compute_duration_and_kinds(
    db: Session,
    *,
    service: Service,
    field: Field | None = None,
    hours: float | None = None,
    days: int | None = None,
    tool_kind: str | None = None,
) -> tuple[int, list[str], Decimal | None, int | None, str | None, Decimal | None]:
    """Validate service-specific inputs and compute (duration_minutes, required_kinds, hours, days, tool_kind, acres)."""
    code = service.code

    if code == "small_tool":
        if days is None or days < 1:
            raise ApiError(400, "bad_request", "days (>= 1) is required for small_tool")
        if tool_kind not in TOOL_KINDS:
            raise ApiError(400, "bad_request", f"tool_kind must be one of {TOOL_KINDS} for small_tool")
        return days * 24 * 60, [tool_kind], None, days, tool_kind, None

    if code == "rotavator":
        if hours is None or hours <= 0:
            raise ApiError(400, "bad_request", "hours (> 0) is required for rotavator")
        dec_hours = Decimal(str(hours)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        duration = max(30, math.ceil(float(dec_hours) * 60))
        return duration, list(service.required_kinds), dec_hours, None, None, field.area_acres if field else None

    # Acre-based services: seed_drill, harvester, straw_reaper
    if field is not None:
        acres = field.area_acres
    elif hours is not None and hours > 0:
        # Allowed only for GET /availability when caller passes hours without field_id
        dec_hours = Decimal(str(hours)).quantize(Decimal("0.1"), rounding=ROUND_HALF_UP)
        duration = max(30, math.ceil(float(dec_hours) * 60))
        return duration, list(service.required_kinds), dec_hours, None, None, None
    else:
        raise ApiError(400, "bad_request", f"field_id is required for {code}")

    speed = float(service.acres_per_hour or Decimal("1.0"))
    duration = max(30, math.ceil((float(acres) / speed) * 60))
    return duration, list(service.required_kinds), None, None, None, acres


def compute_booking_plan(
    db: Session,
    *,
    farmer: Farmer,
    service: Service,
    field: Field | None,
    start_at: datetime,
    hours: float | None = None,
    days: int | None = None,
    tool_kind: str | None = None,
) -> BookingPlan:
    if service.code != "small_tool" and field is None:
        raise ApiError(400, "bad_request", f"field_id is required for {service.code}")
    if field is not None and field.farmer_id != farmer.id:
        raise ApiError(400, "bad_request", "Field does not belong to this farmer")

    duration_minutes, required_kinds, dec_hours, norm_days, norm_tool_kind, acres_planned = (
        compute_duration_and_kinds(
            db, service=service, field=field, hours=hours, days=days, tool_kind=tool_kind
        )
    )

    rate_paise = resolve_rate_paise(db, service, farmer.group_id)
    if service.unit == "hour":
        assert dec_hours is not None
        estimate_paise = round_paise(dec_hours * Decimal(rate_paise))
    elif service.unit == "acre":
        assert acres_planned is not None
        estimate_paise = round_paise(acres_planned * Decimal(rate_paise))
    else:  # day
        assert norm_days is not None
        estimate_paise = norm_days * rate_paise

    if service.code == "small_tool":
        travel_minutes = 0
    else:
        village = db.get(Village, field.village_id) if field is not None else db.get(Village, farmer.village_id)
        travel_minutes = get_travel_minutes(db, village)

    end_at = start_at + timedelta(minutes=duration_minutes)
    return BookingPlan(
        service=service,
        rate_paise=rate_paise,
        estimate_paise=estimate_paise,
        start_at=start_at,
        end_at=end_at,
        duration_minutes=duration_minutes,
        travel_minutes=travel_minutes,
        required_kinds=required_kinds,
        hours=dec_hours,
        days=norm_days,
        tool_kind=norm_tool_kind,
        acres_planned=acres_planned,
    )
