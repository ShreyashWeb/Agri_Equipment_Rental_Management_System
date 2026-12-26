"""Owner/manager dashboard routes: GET /dashboard and GET /dashboard/export."""
from typing import Literal

from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.db import get_db
from app.models.core import User
from app.schemas.dashboard import DashboardOut
from app.services.dashboard import compute_dashboard, dashboard_to_csv

router = APIRouter(tags=["dashboard"])


@router.get("/dashboard", response_model=DashboardOut, response_model_by_alias=True)
def get_dashboard(
    range: Literal["today", "week", "season"] = Query(default="today"),
    _: User = Depends(require("owner", "manager")),
    db: Session = Depends(get_db),
) -> DashboardOut:
    data = compute_dashboard(db, range_name=range)
    return DashboardOut(**data)


@router.get("/dashboard/export")
def export_dashboard(
    range: Literal["today", "week", "season"] = Query(default="today"),
    _: User = Depends(require("owner", "manager")),
    db: Session = Depends(get_db),
) -> Response:
    data = compute_dashboard(db, range_name=range)
    csv_text = dashboard_to_csv(data)
    return Response(
        content=csv_text,
        media_type="text/csv; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="dharti-dashboard-{range}.csv"'},
    )
