"""AI chat tools bound strictly to the verified sender farmer.

None of these tools accept a farmer_id or phone argument: one farmer can NEVER
read or modify another farmer's bookings or dues (06_AI_AGENT.md).
"""
from datetime import date, datetime
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.errors import ApiError
from app.models.activity import InboxItem
from app.models.booking import Booking
from app.models.core import Farmer, Field, Service
from app.models.money import Bill
from app.services.availability import get_available_slots
from app.services.bookings import create_booking as svc_create_booking
from app.services.pricing import compute_booking_plan
from app.timeutil import IST, ist_iso

TOOL_DECLARATIONS: list[dict[str, Any]] = [
    {
        "type": "function",
        "name": "check_availability",
        "description": (
            "Check free slots and get the exact backend-computed price estimate for a service on a date. "
            "Use this before asking the farmer to confirm."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "service": {
                    "type": "string",
                    "enum": ["rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool"],
                },
                "date": {"type": "string", "description": "Target date in YYYY-MM-DD (IST)."},
                "field_id": {"type": "integer", "description": "ID of one of the farmer's fields (required except small_tool)."},
                "hours": {"type": "number", "description": "Planned hours (rotavator only)."},
                "days": {"type": "integer", "description": "Rental days (small_tool only)."},
                "tool_kind": {"type": "string", "enum": ["sprayer", "water_pump"]},
            },
            "required": ["service", "date"],
        },
    },
    {
        "type": "function",
        "name": "create_booking",
        "description": (
            "Create a confirmed booking. ONLY call this after repeating all details and receiving "
            "explicit confirmation (e.g. 'haan' / 'yes') from the farmer, with confirmed=true."
        ),
        "parameters": {
            "type": "object",
            "properties": {
                "service": {
                    "type": "string",
                    "enum": ["rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool"],
                },
                "start_at": {"type": "string", "description": "Slot start time in ISO 8601 with +05:30 offset."},
                "field_id": {"type": "integer"},
                "hours": {"type": "number"},
                "days": {"type": "integer"},
                "tool_kind": {"type": "string", "enum": ["sprayer", "water_pump"]},
                "confirmed": {
                    "type": "boolean",
                    "description": "Must be true only after the farmer explicitly confirmed the booking details.",
                },
            },
            "required": ["service", "start_at", "confirmed"],
        },
    },
    {
        "type": "function",
        "name": "get_my_bookings",
        "description": "List the current farmer's recent and upcoming bookings.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "get_my_dues",
        "description": "Check the current farmer's unpaid bills and total remaining dues.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "type": "function",
        "name": "handover_to_office",
        "description": "Save a message to the office staff inbox when unsure or when the farmer asks for office help.",
        "parameters": {
            "type": "object",
            "properties": {"reason": {"type": "string", "description": "Short summary for the office staff."}},
            "required": ["reason"],
        },
    },
]


def _resolve_field(db: Session, farmer: Farmer, field_id: int | None) -> Field | None:
    if field_id is None:
        return None
    field = db.get(Field, field_id)
    if field is None or field.farmer_id != farmer.id:
        raise ApiError(400, "bad_request", "Field not found for this farmer")
    return field


def execute_tool(
    db: Session,
    *,
    farmer: Farmer,
    name: str,
    arguments: dict[str, Any],
) -> tuple[dict[str, Any], int | None]:
    """Execute one AI tool bound to `farmer`. Returns (json_result, created_booking_id_or_None)."""
    try:
        if name == "check_availability":
            service_code = arguments["service"]
            target_date = date.fromisoformat(arguments["date"])
            field_id = arguments.get("field_id")
            hours = arguments.get("hours")
            days = arguments.get("days")
            tool_kind = arguments.get("tool_kind")

            field = _resolve_field(db, farmer, field_id)
            if service_code != "small_tool" and field is None:
                # Helpful response listing farmer's fields so the AI can ask/select one
                fields = db.scalars(select(Field).where(Field.farmer_id == farmer.id)).all()
                if len(fields) == 1:
                    field = fields[0]
                    field_id = field.id
                else:
                    return {
                        "error": "field_required",
                        "message": "Ask the farmer which field they want.",
                        "fields": [{"id": f.id, "label": f.label, "area_acres": float(f.area_acres)} for f in fields],
                    }, None

            avail = get_available_slots(
                db,
                service_code=service_code,
                target_date=target_date,
                village_id=field.village_id if field else farmer.village_id,
                hours=hours,
                field_id=field_id,
                days=days,
                tool_kind=tool_kind,
            )
            service = db.get(Service, service_code)
            assert service is not None
            sample_start = (
                avail["slots"][0]["start_at"]
                if avail["slots"]
                else datetime(target_date.year, target_date.month, target_date.day, 6, 0, tzinfo=IST)
            )
            plan = compute_booking_plan(
                db,
                farmer=farmer,
                service=service,
                field=field,
                start_at=sample_start,
                hours=hours,
                days=days,
                tool_kind=tool_kind,
            )
            return {
                "service": service_code,
                "date": avail["date"],
                "field_id": field.id if field else None,
                "field_label": field.label if field else None,
                "travel_minutes": avail["travel_minutes"],
                "duration_minutes": avail["duration_minutes"],
                "rate_paise": plan.rate_paise,
                "estimate_paise": plan.estimate_paise,
                "estimate_rupees": round(plan.estimate_paise / 100, 2),
                "slots": [
                    {"start_at": ist_iso(s["start_at"]), "end_at": ist_iso(s["end_at"])}
                    for s in avail["slots"][:8]
                ],
            }, None

        if name == "create_booking":
            if not arguments.get("confirmed"):
                return {
                    "error": "confirmation_required",
                    "message": "Repeat the booking details and price to the farmer and get confirmation (haan) first.",
                }, None

            start_at = datetime.fromisoformat(arguments["start_at"])
            if start_at.tzinfo is None:
                start_at = start_at.replace(tzinfo=IST)

            res = svc_create_booking(
                db,
                farmer_id=farmer.id,  # ALWAYS the verified sender farmer
                service_code=arguments["service"],
                start_at=start_at,
                field_id=arguments.get("field_id"),
                hours=arguments.get("hours"),
                days=arguments.get("days"),
                tool_kind=arguments.get("tool_kind"),
                channel="whatsapp",
                actor_user_id=None,
            )
            return {
                "booking_id": res["id"],
                "status": res["status"],
                "start_at": ist_iso(res["start_at"]),
                "end_at": ist_iso(res["end_at"]),
                "estimate_paise": res["estimate_paise"],
                "estimate_rupees": round(res["estimate_paise"] / 100, 2),
                "resources": res["resources"],
                "hindi_message": res["hindi_message"],
                "suggestion": (
                    {
                        "service": res["suggestion"]["service"],
                        "message": res["suggestion"]["message"],
                        "next_free": ist_iso(res["suggestion"]["next_free"])
                        if res["suggestion"]["next_free"]
                        else None,
                    }
                    if res.get("suggestion")
                    else None
                ),
            }, res["id"]

        if name == "get_my_bookings":
            rows = db.scalars(
                select(Booking)
                .where(Booking.farmer_id == farmer.id)
                .order_by(Booking.start_at.desc())
                .limit(10)
            ).all()
            return {
                "bookings": [
                    {
                        "id": b.id,
                        "service": b.service,
                        "status": b.status,
                        "start_at": ist_iso(b.start_at),
                        "end_at": ist_iso(b.end_at),
                        "estimate_rupees": round(b.estimate_paise / 100, 2),
                    }
                    for b in rows
                ]
            }, None

        if name == "get_my_dues":
            bills = db.scalars(
                select(Bill)
                .where(Bill.farmer_id == farmer.id, Bill.due_paise > 0)
                .order_by(Bill.created_at.desc())
            ).all()
            total_due = sum(b.due_paise for b in bills)
            return {
                "total_due_paise": total_due,
                "total_due_rupees": round(total_due / 100, 2),
                "unpaid_bills": [
                    {
                        "bill_id": b.id,
                        "booking_id": b.booking_id,
                        "total_rupees": round(b.total_paise / 100, 2),
                        "paid_rupees": round(b.paid_paise / 100, 2),
                        "due_rupees": round(b.due_paise / 100, 2),
                        "status": b.status,
                    }
                    for b in bills
                ],
            }, None

        if name == "handover_to_office":
            item = InboxItem(
                kind="chat_handover",
                farmer_id=farmer.id,
                phone=farmer.whatsapp_number or farmer.phone,
                text=(arguments.get("reason") or "Farmer asked for office help").strip(),
                status="open",
            )
            db.add(item)
            db.commit()
            return {"status": "handed_over", "inbox_item_id": item.id}, None

        return {"error": "unknown_tool", "message": f"Tool {name!r} is not supported"}, None

    except ApiError as exc:
        return {"error": exc.error, "message": exc.message, **exc.extra}, None
    except Exception as exc:
        return {"error": "tool_error", "message": str(exc)}, None
