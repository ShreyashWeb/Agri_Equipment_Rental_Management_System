"""Additional read endpoints used by the frontend screens: /maintenance, /tools, /bookings, /admin/pending-users."""
from decimal import Decimal

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel, Field as PydField
from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.auth.deps import require
from app.db import get_db
from app.errors import ApiError
from app.models.booking import Booking, BookingResource
from app.models.core import Farmer, Resource, User
from app.models.money import Bill
from app.models.work import Breakdown, JobRecord, ServiceLog, SparePart, ToolRental
from app.services.audit import log_audit
from app.timeutil import ist_iso, now_utc

router = APIRouter(tags=["extras"])


@router.get("/maintenance")
def get_maintenance(
    _: User = Depends(require("owner", "manager")),
    db: Session = Depends(get_db),
) -> dict:
    alerts: list[dict] = []

    # Active breakdowns
    bds = db.scalars(select(Breakdown).order_by(Breakdown.reported_at.desc()).limit(50)).all()
    for bd in bds:
        res = db.get(Resource, bd.resource_id)
        alerts.append(
            {
                "id": bd.id,
                "resource_id": bd.resource_id,
                "resource_name": res.name if res else f"Machine #{bd.resource_id}",
                "kind": "breakdown",
                "severity": "critical" if bd.resolved_at is None else "info",
                "title": bd.note,
                "detail": f"Reported at {ist_iso(bd.reported_at)}",
                "reported_at": ist_iso(bd.reported_at),
                "resolved": bd.resolved_at is not None,
            }
        )

    # Service-due alerts from resources.engine_hours vs next_service_hours
    machines = db.scalars(
        select(Resource).where(Resource.type.in_(("tractor", "harvester"))).order_by(Resource.name)
    ).all()
    for m in machines:
        if m.next_service_hours is not None and m.engine_hours >= m.next_service_hours - 25:
            overdue = m.engine_hours >= m.next_service_hours
            alerts.append(
                {
                    "id": 10000 + m.id,
                    "resource_id": m.id,
                    "resource_name": m.name,
                    "kind": "overdue" if overdue else "service_due",
                    "severity": "critical" if overdue else "warning",
                    "title": f"Service {'overdue — AUTO-LOCKED' if overdue else 'due soon'} ({float(m.engine_hours)}h / {float(m.next_service_hours)}h)",
                    "detail": (
                        f"{m.name} is automatically locked from new bookings until service is logged."
                        if overdue
                        else f"{m.name} has logged {float(m.engine_hours)} engine hours."
                    ),
                    "engine_hours": float(m.engine_hours),
                    "service_due_hours": float(m.next_service_hours),
                    "service_locked": overdue,
                    "owner_type": m.owner_type,
                    "partner_name": m.partner_name,
                    "reported_at": ist_iso(now_utc()),
                    "resolved": False,
                }
            )

    spares_rows = db.scalars(select(SparePart).order_by(SparePart.name)).all()
    spares = [
        {
            "id": sp.id,
            "name": sp.name,
            "machine_fit": "Fleet",
            "in_stock": sp.qty,
            "min_stock": sp.min_qty,
            "unit_cost_paise": sp.unit_cost_paise,
        }
        for sp in spares_rows
    ]

    # Operator hours summary
    ops = db.scalars(select(User).where(User.role == "operator", User.active.is_(True)).order_by(User.name)).all()
    jobs = db.scalars(select(JobRecord).where(JobRecord.meter_end.is_not(None))).all()
    hours_by_op: dict[int, float] = {}
    for j in jobs:
        if j.meter_end is not None:
            hours_by_op[j.operator_user_id] = hours_by_op.get(j.operator_user_id, 0.0) + float(
                j.meter_end - j.meter_start
            )

    rate_per_hour_paise = 15000  # Rs 150/hr sample operator rate
    payroll = []
    for op in ops:
        hrs = round(hours_by_op.get(op.id, 0.0), 1)
        payable = int(round(hrs * rate_per_hour_paise))
        payroll.append(
            {
                "id": op.id,
                "name": op.name,
                "hours_this_season": hrs,
                "rate_per_hour_paise": rate_per_hour_paise,
                "payable_paise": payable,
                "paid_paise": 0,
                "status": "due" if payable > 0 else "settled",
            }
        )

    return {"alerts": alerts, "spares": spares, "payroll": payroll}


class ServiceCompleteIn(BaseModel):
    note: str = PydField(default="Scheduled service completed", min_length=1, max_length=300)
    cost_paise: int = PydField(default=0, ge=0)
    interval_hours: float = PydField(default=250.0, gt=0, le=2000)


@router.post("/maintenance/{resource_id}/service-complete")
def complete_machine_service(
    resource_id: int,
    body: ServiceCompleteIn,
    user: User = Depends(require("owner", "manager")),
    db: Session = Depends(get_db),
) -> dict:
    """Log completed maintenance service, extend next_service_hours, and unlock a service-locked machine."""
    res = db.get(Resource, resource_id)
    if res is None:
        raise ApiError(404, "not_found", "Machine not found")
    if res.type == "operator":
        raise ApiError(400, "bad_request", "Cannot log machine service on an operator")

    now = now_utc()
    before = {
        "status": res.status,
        "engine_hours": float(res.engine_hours),
        "next_service_hours": float(res.next_service_hours) if res.next_service_hours is not None else None,
    }
    res.next_service_hours = (res.engine_hours + Decimal(str(body.interval_hours))).quantize(Decimal("0.1"))
    if res.status in ("maintenance", "breakdown"):
        res.status = "available"

    # Resolve any open breakdown tickets on this resource
    open_bds = db.scalars(
        select(Breakdown).where(Breakdown.resource_id == res.id, Breakdown.resolved_at.is_(None))
    ).all()
    for bd in open_bds:
        bd.resolved_at = now

    db.add(
        ServiceLog(
            resource_id=res.id,
            engine_hours_at=res.engine_hours,
            note=body.note.strip(),
            cost_paise=body.cost_paise,
        )
    )
    log_audit(
        db,
        action="service_completed_unlocked",
        entity="resource",
        entity_id=res.id,
        user_id=user.id,
        reason=body.note.strip(),
        before=before,
        after={
            "status": res.status,
            "engine_hours": float(res.engine_hours),
            "next_service_hours": float(res.next_service_hours),
        },
    )
    db.commit()
    return {
        "resource_id": res.id,
        "resource_name": res.name,
        "status": res.status,
        "engine_hours": float(res.engine_hours),
        "next_service_hours": float(res.next_service_hours),
        "service_locked": False,
    }


@router.get("/tools")
def list_tool_rentals(
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> list[dict]:
    rentals = db.scalars(select(ToolRental).order_by(ToolRental.out_at.desc()).limit(100)).all()
    now = now_utc()
    out: list[dict] = []
    for r in rentals:
        booking = db.get(Booking, r.booking_id)
        tool = db.get(Resource, r.resource_id)
        farmer = (
            db.scalar(select(Farmer).options(selectinload(Farmer.village)).where(Farmer.id == booking.farmer_id))
            if booking
            else None
        )
        if r.in_at is not None:
            status = "returned"
        elif now > r.due_at:
            status = "late"
        else:
            status = "checked_out"
        out.append(
            {
                "booking_id": r.booking_id,
                "tool_id": r.resource_id,
                "tool_name": tool.name if tool else f"Tool #{r.resource_id}",
                "tool_code": f"TL-{r.resource_id}",
                "category": tool.kind if tool and tool.kind in ("sprayer", "water_pump") else "sprayer",
                "farmer_id": farmer.id if farmer else 0,
                "farmer_name": farmer.name if farmer else "Farmer",
                "farmer_phone": farmer.phone if farmer else "",
                "village": farmer.village.name if farmer and farmer.village else "",
                "checked_out_at": ist_iso(r.out_at),
                "due_back_at": ist_iso(r.due_at),
                "checked_in_at": ist_iso(r.in_at) if r.in_at else None,
                "status": status,
                "deposit_paise": r.deposit_paise,
                "daily_rate_paise": booking.rate_paise if booking else 30000,
                "days_out": booking.days if booking else 1,
                "late_days": r.late_days,
                "out_condition": r.condition_out,
                "in_condition": r.condition_in,
                "late_fee_paise": r.late_fee_paise,
                "damage_deduction_paise": r.damage_paise,
                "refund_paise": r.refund_paise,
            }
        )
    return out


_BOOKING_TO_CRM = {
    "pending": "registration_initiated",
    "confirmed": "request_in_progress",
    "in_progress": "request_in_progress",
    "completed": "completed",
    "cancelled": "cancelled",
}


@router.get("/bookings")
def list_bookings(
    status: str | None = Query(default=None),
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> list[dict]:
    stmt = (
        select(Booking)
        .options(
            selectinload(Booking.farmer).selectinload(Farmer.village),
            selectinload(Booking.field),
            selectinload(Booking.reservations).selectinload(BookingResource.resource),
        )
        .order_by(Booking.requested_at.desc())
        .limit(100)
    )
    if status and status != "all":
        if status == "registration_initiated":
            stmt = stmt.where(Booking.status == "pending")
        elif status == "request_in_progress":
            stmt = stmt.where(Booking.status.in_(("confirmed", "in_progress")))
        else:
            stmt = stmt.where(Booking.status == status)
    rows = db.scalars(stmt).all()
    booking_ids = [b.id for b in rows]
    bills_by_booking = (
        {
            bill.booking_id: bill
            for bill in db.scalars(select(Bill).where(Bill.booking_id.in_(booking_ids))).all()
        }
        if booking_ids
        else {}
    )
    out: list[dict] = []
    for b in rows:
        bill = bills_by_booking.get(b.id)
        active_res = [r.resource for r in b.reservations if r.active]
        machine = next((r.name for r in active_res if r.type in ("tractor", "harvester", "tool")), None)
        operator = next((r.name for r in active_res if r.type == "operator"), None)
        out.append(
            {
                "id": f"BK-{b.id}",
                "booking_id": b.id,
                "status": _BOOKING_TO_CRM.get(b.status, "request_in_progress"),
                "payment_status": bill.status if bill else "unpaid",
                "source": "whatsapp" if b.channel == "whatsapp" else "phone",
                "service": b.service,
                "requested_date": ist_iso(b.start_at)[:10],
                "start_at": ist_iso(b.start_at),
                "end_at": ist_iso(b.end_at),
                "estimate_paise": b.estimate_paise,
                "created_at": ist_iso(b.created_at),
                "farmer": {
                    "id": b.farmer.id,
                    "name": b.farmer.name,
                    "phone": b.farmer.phone,
                    "village": b.farmer.village.name if b.farmer.village else "",
                },
                "field": {
                    "id": b.field.id if b.field else 0,
                    "label": b.field.label if b.field else (b.tool_kind or "Tool Rental"),
                    "area_acres": float(b.field.area_acres) if b.field else 0,
                    "crop": (b.field.crop or "—") if b.field else "—",
                },
                "assigned_machine": machine,
                "assigned_operator": operator,
            }
        )
    return out


@router.get("/admin/pending-users")
def list_pending_users(
    _: User = Depends(require("owner", "manager")),
    db: Session = Depends(get_db),
) -> list[dict]:
    rows = db.scalars(select(User).where(User.active.is_(False)).order_by(User.created_at.desc())).all()
    return [
        {
            "id": u.id,
            "name": u.name,
            "email": u.email or "",
            "phone": "",
            "requested_role": u.role,
            "status": "pending",
            "created_at": ist_iso(u.created_at),
        }
        for u in rows
    ]
