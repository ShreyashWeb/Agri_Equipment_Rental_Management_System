"""Operator job routes: start, complete, confirm, and manager waive-stuck."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.db import get_db
from app.models.core import User
from app.schemas.work import (
    JobCompleteIn,
    JobCompleteOut,
    JobConfirmIn,
    JobConfirmOut,
    JobLocationIn,
    JobLocationOut,
    JobStartIn,
    JobStartOut,
    PublicConfirmActionIn,
    PublicConfirmOut,
    WaiveStuckIn,
    WaiveStuckOut,
)
from app.services.jobs import (
    complete_job,
    confirm_job,
    get_public_confirm_details,
    make_confirm_url,
    record_operator_location,
    start_job,
    submit_public_confirmation,
    waive_stuck_time,
)

router = APIRouter(tags=["jobs"])


@router.post("/jobs/{booking_id}/location", response_model=JobLocationOut)
def post_job_location(
    booking_id: int,
    body: JobLocationIn,
    user: User = Depends(require("operator")),
    db: Session = Depends(get_db),
) -> JobLocationOut:
    res = record_operator_location(
        db,
        booking_id=booking_id,
        lat=body.lat,
        lng=body.lng,
        stage=body.stage,
        user=user,
    )
    return JobLocationOut(**res)


@router.post("/jobs/{booking_id}/start", response_model=JobStartOut)
def post_job_start(
    booking_id: int,
    body: JobStartIn,
    user: User = Depends(require("operator")),
    db: Session = Depends(get_db),
) -> JobStartOut:
    job = start_job(
        db,
        booking_id=booking_id,
        meter_start=body.meter_start,
        user=user,
        lat=body.lat,
        lng=body.lng,
        start_photo_url=body.start_photo_url,
    )
    return JobStartOut(
        booking_id=job.booking_id,
        status="in_progress",
        meter_start=float(job.meter_start),
        started_at=job.started_at,
        start_lat=float(job.start_lat) if job.start_lat is not None else None,
        start_lng=float(job.start_lng) if job.start_lng is not None else None,
        start_photo_url=job.start_photo_url,
    )


@router.post("/jobs/{booking_id}/complete", response_model=JobCompleteOut)
def post_job_complete(
    booking_id: int,
    body: JobCompleteIn,
    user: User = Depends(require("operator")),
    db: Session = Depends(get_db),
) -> JobCompleteOut:
    job = complete_job(
        db,
        booking_id=booking_id,
        meter_end=body.meter_end,
        acres_done=body.acres_done,
        stuck_minutes=body.stuck_minutes,
        photo_url=body.photo_url,
        user=user,
    )
    assert job.meter_end is not None and job.completed_at is not None
    token, confirm_url = make_confirm_url(job.booking_id)
    return JobCompleteOut(
        booking_id=job.booking_id,
        meter_start=float(job.meter_start),
        meter_end=float(job.meter_end),
        hours_worked=float(job.meter_end - job.meter_start),
        acres_done=float(job.acres_done) if job.acres_done is not None else None,
        stuck_minutes=job.stuck_minutes,
        stuck_waived_minutes=job.stuck_waived_minutes,
        photo_url=job.photo_url,
        completed_at=job.completed_at,
        confirm_token=token,
        confirm_url=confirm_url,
    )


@router.get("/jobs/confirm/{token}", response_model=PublicConfirmOut)
def get_public_job_confirm(
    token: str,
    db: Session = Depends(get_db),
) -> PublicConfirmOut:
    """Public no-login endpoint for farmers opening their WhatsApp/SMS confirmation link."""
    res = get_public_confirm_details(db, token=token)
    return PublicConfirmOut(**res)


@router.post("/jobs/confirm/{token}", response_model=PublicConfirmOut)
def post_public_job_confirm(
    token: str,
    body: PublicConfirmActionIn,
    db: Session = Depends(get_db),
) -> PublicConfirmOut:
    """Public no-login endpoint for farmers to confirm completed work or raise a dispute."""
    res = submit_public_confirmation(db, token=token, action=body.action, note=body.note)
    return PublicConfirmOut(**res)


@router.post("/jobs/{booking_id}/confirm", response_model=JobConfirmOut)
def post_job_confirm(
    booking_id: int,
    body: JobConfirmIn,
    user: User = Depends(require("operator")),
    db: Session = Depends(get_db),
) -> JobConfirmOut:
    res = confirm_job(db, booking_id=booking_id, farmer_name=body.farmer_name, user=user)
    return JobConfirmOut(**res)


@router.post("/jobs/{booking_id}/waive-stuck", response_model=WaiveStuckOut)
def post_waive_stuck(
    booking_id: int,
    body: WaiveStuckIn,
    user: User = Depends(require("manager")),
    db: Session = Depends(get_db),
) -> WaiveStuckOut:
    res = waive_stuck_time(
        db,
        booking_id=booking_id,
        waive_minutes=body.waive_minutes,
        reason=body.reason,
        user=user,
    )
    return WaiveStuckOut(**res)
