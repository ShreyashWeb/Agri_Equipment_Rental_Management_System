"""Tool rental routes: POST /tools/{booking_id}/out and /in (staff, manager)."""
from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.db import get_db
from app.models.core import User
from app.schemas.work import ToolInIn, ToolInResp, ToolOutIn, ToolOutResp
from app.services.tools import checkin_tool, checkout_tool

router = APIRouter(tags=["tools"])


@router.post("/tools/{booking_id}/out", response_model=ToolOutResp, status_code=201)
def post_tool_out(
    booking_id: int,
    body: ToolOutIn,
    user: User = Depends(require("staff", "manager")),
    db: Session = Depends(get_db),
) -> ToolOutResp:
    res = checkout_tool(
        db,
        booking_id=booking_id,
        condition_out=body.condition_out,
        deposit_mode=body.deposit_mode,
        user=user,
    )
    return ToolOutResp(**res)


@router.post("/tools/{booking_id}/in", response_model=ToolInResp)
def post_tool_in(
    booking_id: int,
    body: ToolInIn,
    user: User = Depends(require("staff", "manager")),
    db: Session = Depends(get_db),
) -> ToolInResp:
    res = checkin_tool(
        db,
        booking_id=booking_id,
        condition_in=body.condition_in,
        damage_paise=body.damage_paise,
        returned_at=body.returned_at,
        user=user,
    )
    return ToolInResp(**res)
