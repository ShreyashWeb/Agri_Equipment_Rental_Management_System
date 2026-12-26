"""Owner/manager dashboard numbers: income, running cost, held deposits, per-machine stats, dues by village."""
import csv
from datetime import date, datetime, time, timedelta
import io

from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import Range
from sqlalchemy.orm import Session

from app.config import get_settings
from app.models.booking import Booking, BookingResource
from app.models.core import Farmer, Field, Resource, Village
from app.models.money import Bill
from app.models.work import Breakdown, DieselLog, JobRecord, ServiceLog, ToolRental
from app.services.travel import haversine_km
from app.timeutil import IST, now_utc, to_ist


def resolve_range(range_name: str, as_of: datetime | None = None) -> tuple[datetime, datetime, int]:
    """Return (start_ist, end_ist, days_count) for 'today', 'week', or 'season'."""
    now_ist = to_ist(as_of or now_utc())
    today = now_ist.date()

    if range_name == "today":
        start_d = today
        end_d = today
    elif range_name == "week":
        start_d = today - timedelta(days=6)
        end_d = today
    elif range_name == "season":
        m = today.month
        y = today.year
        if 6 <= m <= 10:  # Kharif: Jun 1 - Oct 31
            start_d, end_d = date(y, 6, 1), date(y, 10, 31)
        elif m >= 11:     # Rabi: Nov 1 - Mar 31 (next year)
            start_d, end_d = date(y, 11, 1), date(y + 1, 3, 31)
        elif m <= 3:      # Rabi: Nov 1 (prev year) - Mar 31
            start_d, end_d = date(y - 1, 11, 1), date(y, 3, 31)
        else:             # Zaid / Summer: Apr 1 - May 31
            start_d, end_d = date(y, 4, 1), date(y, 5, 31)
    else:
        raise ValueError(f"Unsupported range: {range_name}")

    start_dt = datetime.combine(start_d, time(0, 0, 0), tzinfo=IST)
    end_dt = datetime.combine(end_d, time(23, 59, 59), tzinfo=IST)
    # For busy_percent in season, use elapsed days up to today (at least 1) so early-season busy% is meaningful.
    effective_end_d = min(end_d, today) if range_name == "season" else end_d
    days_count = max(1, (effective_end_d - start_d).days + 1)
    return start_dt, end_dt, days_count


def compute_dashboard(db: Session, *, range_name: str, as_of: datetime | None = None) -> dict:
    start_dt, end_dt, days_count = resolve_range(range_name, as_of=as_of)
    end_excl = end_dt + timedelta(seconds=1)
    settings = get_settings()
    working_hours_per_day = max(1, settings.work_end_hour - settings.work_start_hour)
    capacity_seconds = days_count * working_hours_per_day * 3600

    # Total income (billed in range)
    income_paise = int(
        db.scalar(
            select(func.coalesce(func.sum(Bill.total_paise), 0)).where(
                Bill.created_at >= start_dt, Bill.created_at < end_excl
            )
        )
        or 0
    )

    # Total running cost: diesel + service_logs + breakdowns.repair_cost_paise
    diesel_total = int(
        db.scalar(
            select(func.coalesce(func.sum(DieselLog.amount_paise), 0)).where(
                DieselLog.filled_at >= start_dt, DieselLog.filled_at < end_excl
            )
        )
        or 0
    )
    service_total = int(
        db.scalar(
            select(func.coalesce(func.sum(ServiceLog.cost_paise), 0)).where(
                ServiceLog.serviced_at >= start_dt, ServiceLog.serviced_at < end_excl
            )
        )
        or 0
    )
    repair_total = int(
        db.scalar(
            select(func.coalesce(func.sum(Breakdown.repair_cost_paise), 0)).where(
                Breakdown.reported_at >= start_dt,
                Breakdown.reported_at < end_excl,
                Breakdown.repair_cost_paise.is_not(None),
            )
        )
        or 0
    )
    running_cost_paise = diesel_total + service_total + repair_total

    # Held tool deposits (tracked separately from dues/income until check-in)
    held_deposits_paise = int(
        db.scalar(
            select(func.coalesce(func.sum(ToolRental.deposit_paise), 0)).where(
                ToolRental.deposit_status == "held"
            )
        )
        or 0
    )

    # Per-machine metrics (main powered machines: tractors & harvesters)
    machines = db.scalars(
        select(Resource)
        .where(Resource.type.in_(("tractor", "harvester")))
        .order_by(Resource.type.asc(), Resource.name.asc())
    ).all()

    machine_income_rows = db.execute(
        select(BookingResource.resource_id, func.coalesce(func.sum(Bill.total_paise), 0))
        .join(Bill, Bill.booking_id == BookingResource.booking_id)
        .where(
            BookingResource.active.is_(True),
            Bill.created_at >= start_dt,
            Bill.created_at < end_excl,
        )
        .group_by(BookingResource.resource_id)
    ).all()
    income_by_machine = {rid: int(val) for rid, val in machine_income_rows}

    diesel_by_machine = dict(
        db.execute(
            select(DieselLog.resource_id, func.coalesce(func.sum(DieselLog.amount_paise), 0))
            .where(DieselLog.filled_at >= start_dt, DieselLog.filled_at < end_excl)
            .group_by(DieselLog.resource_id)
        ).all()
    )
    service_by_machine = dict(
        db.execute(
            select(ServiceLog.resource_id, func.coalesce(func.sum(ServiceLog.cost_paise), 0))
            .where(ServiceLog.serviced_at >= start_dt, ServiceLog.serviced_at < end_excl)
            .group_by(ServiceLog.resource_id)
        ).all()
    )
    repair_by_machine = dict(
        db.execute(
            select(Breakdown.resource_id, func.coalesce(func.sum(Breakdown.repair_cost_paise), 0))
            .where(
                Breakdown.reported_at >= start_dt,
                Breakdown.reported_at < end_excl,
                Breakdown.repair_cost_paise.is_not(None),
            )
            .group_by(Breakdown.resource_id)
        ).all()
    )

    # Busy seconds per machine (reservations overlapping the range)
    window = Range(start_dt, end_excl, bounds="[)")
    res_periods = db.execute(
        select(BookingResource.resource_id, BookingResource.period)
        .join(Booking, Booking.id == BookingResource.booking_id)
        .where(
            BookingResource.active.is_(True),
            Booking.status.in_(("confirmed", "in_progress", "completed")),
            BookingResource.period.op("&&")(window),
        )
    ).all()
    busy_seconds_by_machine: dict[int, float] = {}
    for rid, period in res_periods:
        if period.lower is None or period.upper is None:
            continue
        clipped_start = max(period.lower, start_dt)
        clipped_end = min(period.upper, end_excl)
        if clipped_end > clipped_start:
            busy_seconds_by_machine[rid] = busy_seconds_by_machine.get(rid, 0.0) + (
                clipped_end - clipped_start
            ).total_seconds()

    machine_out: list[dict] = []
    for m in machines:
        cost = (
            int(diesel_by_machine.get(m.id, 0) or 0)
            + int(service_by_machine.get(m.id, 0) or 0)
            + int(repair_by_machine.get(m.id, 0) or 0)
        )
        busy_pct = min(100, round((busy_seconds_by_machine.get(m.id, 0.0) / capacity_seconds) * 100))
        machine_out.append(
            {
                "id": m.id,
                "name": m.name,
                "income_paise": income_by_machine.get(m.id, 0),
                "cost_paise": cost,
                "busy_percent": busy_pct,
            }
        )

    # Dues by village (across all unpaid/part_paid bills)
    due_rows = db.execute(
        select(Village.id, Village.name, func.sum(Bill.due_paise).label("due_sum"))
        .join(Farmer, Farmer.village_id == Village.id)
        .join(Bill, Bill.farmer_id == Farmer.id)
        .where(Bill.due_paise > 0)
        .group_by(Village.id, Village.name)
        .order_by(func.sum(Bill.due_paise).desc(), Village.name.asc())
    ).all()
    dues_out = [
        {"village_id": vid, "village": vname, "due_paise": int(due_sum)}
        for vid, vname, due_sum in due_rows
    ]

    # Operator check-in locations (captured before starting or at job start)
    op_resources = db.scalars(
        select(Resource)
        .where(
            Resource.type == "operator",
            Resource.last_lat.is_not(None),
            Resource.last_lng.is_not(None),
            Resource.last_location_at.is_not(None),
        )
        .order_by(Resource.last_location_at.desc())
    ).all()
    operator_locations: list[dict] = []
    for op in op_resources:
        lat_f, lng_f = float(op.last_lat), float(op.last_lng)  # type: ignore[arg-type]
        farmer_name: str | None = None
        village_name: str | None = None
        dist_km: float | None = None
        if op.last_location_booking_id is not None:
            b = db.get(Booking, op.last_location_booking_id)
            if b is not None:
                farmer = db.get(Farmer, b.farmer_id)
                if farmer is not None:
                    farmer_name = farmer.name
                vid = None
                if b.field_id is not None:
                    fld = db.get(Field, b.field_id)
                    if fld is not None:
                        vid = fld.village_id
                if vid is None and farmer is not None:
                    vid = farmer.village_id
                if vid is not None:
                    vil = db.get(Village, vid)
                    if vil is not None:
                        village_name = vil.name
                        if vil.lat is not None and vil.lng is not None:
                            dist_km = round(haversine_km(lat_f, lng_f, float(vil.lat), float(vil.lng)), 2)

        operator_locations.append(
            {
                "operator_id": op.id,
                "operator_name": op.name,
                "booking_id": op.last_location_booking_id,
                "farmer_name": farmer_name,
                "village": village_name,
                "stage": op.last_location_stage or "at_start",
                "lat": lat_f,
                "lng": lng_f,
                "distance_km": dist_km,
                "captured_at": op.last_location_at,
                "map_url": f"https://www.google.com/maps?q={lat_f},{lng_f}",
            }
        )

    # Fleet Partner revenue-share settlements (computed from immutable payments ledger)
    partner_machines = db.scalars(
        select(Resource)
        .where(Resource.owner_type == "partner", Resource.partner_name.is_not(None))
        .order_by(Resource.partner_name.asc(), Resource.id.asc())
    ).all()
    partner_groups: dict[tuple[str, str], list[Resource]] = {}
    for pm in partner_machines:
        key = (pm.partner_name or "Partner Fleet", pm.lease_mode)
        partner_groups.setdefault(key, []).append(pm)

    partner_settlements: list[dict] = []
    for (p_name, lease_mode), res_list in partner_groups.items():
        r_ids = [r.id for r in res_list]
        avg_share = round(sum(float(r.partner_share_pct) for r in res_list) / len(res_list), 2)

        bill_rows = db.execute(
            select(Bill.booking_id, Bill.total_paise, Bill.paid_paise)
            .where(
                Bill.created_at >= start_dt,
                Bill.created_at < end_excl,
                Bill.booking_id.in_(
                    select(BookingResource.booking_id).where(
                        BookingResource.resource_id.in_(r_ids),
                        BookingResource.active.is_(True),
                    )
                ),
            )
        ).all()

        b_ids = [bid for bid, _, _ in bill_rows if bid is not None]
        gross_billed = sum(int(tot) for _, tot, _ in bill_rows)
        gross_collected = sum(int(paid) for _, _, paid in bill_rows)

        j_rows = (
            db.scalars(select(JobRecord).where(JobRecord.booking_id.in_(b_ids))).all()
            if b_ids
            else []
        )

        diesel_deducted = 0
        operator_pay_deducted = 0
        if lease_mode == "dry_lease":
            raw_diesel = int(
                db.scalar(
                    select(func.coalesce(func.sum(DieselLog.amount_paise), 0)).where(
                        DieselLog.resource_id.in_(r_ids),
                        DieselLog.filled_at >= start_dt,
                        DieselLog.filled_at < end_excl,
                    )
                )
                or 0
            )
            op_hours = sum(
                float(jr.meter_end - jr.meter_start)
                for jr in j_rows
                if jr.meter_end is not None and jr.meter_end >= jr.meter_start
            )
            raw_op_pay = int(round(op_hours * 15000))  # Rs 150/hr operator wage
            diesel_deducted = min(raw_diesel, gross_collected)
            operator_pay_deducted = min(raw_op_pay, max(0, gross_collected - diesel_deducted))

        net_split_base = max(0, gross_collected - diesel_deducted - operator_pay_deducted)
        partner_payout = int(round(net_split_base * (avg_share / 100.0)))
        platform_commission = net_split_base - partner_payout

        verified_proof = 0
        for jr in j_rows:
            if jr.meter_end is not None and (
                jr.photo_url is not None or jr.start_lat is not None or jr.confirmed_at is not None
            ):
                verified_proof += 1

        partner_settlements.append(
            {
                "partner_name": p_name,
                "lease_mode": lease_mode,
                "tractor_count": len(res_list),
                "partner_share_pct": avg_share,
                "jobs_count": len(bill_rows),
                "gross_billed_paise": gross_billed,
                "gross_collected_paise": gross_collected,
                "diesel_deducted_paise": diesel_deducted,
                "operator_pay_deducted_paise": operator_pay_deducted,
                "net_split_base_paise": net_split_base,
                "platform_commission_paise": platform_commission,
                "partner_payout_paise": partner_payout,
                "verified_proof_jobs": verified_proof,
            }
        )

    return {
        "range": range_name,
        "from_": start_dt,
        "to": end_dt,
        "income_paise": income_paise,
        "running_cost_paise": running_cost_paise,
        "held_deposits_paise": held_deposits_paise,
        "machines": machine_out,
        "dues_by_village": dues_out,
        "operator_locations": operator_locations,
        "partner_settlements": partner_settlements,
    }


def dashboard_to_csv(data: dict) -> str:
    buf = io.StringIO()
    w = csv.writer(buf)
    w.writerow(["Summary", "Value (Rs)"])
    w.writerow(["Range", data["range"]])
    w.writerow(["Income", f"{data['income_paise'] / 100:.2f}"])
    w.writerow(["Running Cost", f"{data['running_cost_paise'] / 100:.2f}"])
    w.writerow(["Held Tool Deposits", f"{data['held_deposits_paise'] / 100:.2f}"])
    w.writerow([])
    w.writerow(["Machine", "Income (Rs)", "Cost (Rs)", "Busy %"])
    for m in data["machines"]:
        w.writerow([m["name"], f"{m['income_paise'] / 100:.2f}", f"{m['cost_paise'] / 100:.2f}", m["busy_percent"]])
    w.writerow([])
    w.writerow(["Village", "Due (Rs)"])
    for v in data["dues_by_village"]:
        w.writerow([v["village"], f"{v['due_paise'] / 100:.2f}"])
    return buf.getvalue()
