"""Diesel and breakdown routes."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.db import get_db
from app.models.core import User
from app.schemas.work import BreakdownIn, BreakdownOut, DieselIn, DieselOut
from app.services.jobs import record_diesel, report_breakdown

router = APIRouter(tags=["work"])


@router.post("/diesel", response_model=DieselOut, status_code=201)
def post_diesel(
    body: DieselIn,
    user: User = Depends(require("operator", "manager")),
    db: Session = Depends(get_db),
) -> DieselOut:
    log = record_diesel(
        db,
        resource_id=body.resource_id,
        booking_id=body.booking_id,
        litres=body.litres,
        amount_paise=body.amount_paise,
        user=user,
    )
    return DieselOut(
        id=log.id,
        resource_id=log.resource_id,
        booking_id=log.booking_id,
        litres=float(log.litres),
        amount_paise=log.amount_paise,
        filled_at=log.filled_at,
    )


@router.post("/breakdowns", response_model=BreakdownOut, status_code=201)
def post_breakdown(
    body: BreakdownIn,
    user: User = Depends(require("operator", "manager")),
    db: Session = Depends(get_db),
) -> BreakdownOut:
    res = report_breakdown(
        db,
        resource_id=body.resource_id,
        booking_id=body.booking_id,
        note=body.note,
        user=user,
    )
    return BreakdownOut(**res)
