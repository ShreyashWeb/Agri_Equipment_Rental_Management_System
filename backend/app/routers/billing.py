"""Bills and append-only payments routes."""
from typing import Literal

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth.deps import require
from app.db import get_db
from app.models.core import User
from app.schemas.work import (
    BillDetailOut,
    BillListItemOut,
    PaymentActionOut,
    PaymentCreateIn,
    PaymentOut,
    PaymentReverseIn,
    RemindOut,
)
from app.services.billing import (
    get_bill_detail,
    list_bills,
    list_payments,
    record_payment,
    reverse_payment,
    send_due_reminder,
)
from app.timeutil import InputDatetime

router = APIRouter(tags=["billing"])


@router.get("/bills", response_model=list[BillListItemOut])
def get_bills(
    status: Literal["unpaid", "part_paid", "paid"] | None = Query(default=None),
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> list[BillListItemOut]:
    return [BillListItemOut(**row) for row in list_bills(db, status=status)]


@router.get("/bills/{bill_id}", response_model=BillDetailOut)
def get_bill(
    bill_id: int,
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> BillDetailOut:
    return BillDetailOut(**get_bill_detail(db, bill_id=bill_id))


@router.post("/bills/{bill_id}/remind", response_model=RemindOut)
def post_bill_remind(
    bill_id: int,
    _: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> RemindOut:
    return RemindOut(**send_due_reminder(db, bill_id=bill_id))


@router.get("/payments", response_model=list[PaymentOut])
def get_payments(
    bill_id: int | None = Query(default=None),
    from_: InputDatetime | None = Query(default=None, alias="from"),
    to: InputDatetime | None = Query(default=None),
    _: User = Depends(require("owner", "manager", "staff")),
    db: Session = Depends(get_db),
) -> list[PaymentOut]:
    rows = list_payments(db, bill_id=bill_id, date_from=from_, date_to=to)
    return [
        PaymentOut(
            id=p.id,
            bill_id=p.bill_id,
            amount_paise=p.amount_paise,
            mode=p.mode,
            reference=p.reference,
            reverses_payment_id=p.reverses_payment_id,
            reason=p.reason,
            received_at=p.received_at,
        )
        for p in rows
    ]


@router.post("/payments", response_model=PaymentActionOut, status_code=201)
def post_payment(
    body: PaymentCreateIn,
    user: User = Depends(require("manager", "staff")),
    db: Session = Depends(get_db),
) -> PaymentActionOut:
    res = record_payment(
        db,
        bill_id=body.bill_id,
        amount_paise=body.amount_paise,
        mode=body.mode,
        reference=body.reference,
        user=user,
    )
    return PaymentActionOut(**res)


@router.post("/payments/{payment_id}/reverse", response_model=PaymentActionOut, status_code=201)
def post_payment_reverse(
    payment_id: int,
    body: PaymentReverseIn,
    user: User = Depends(require("manager")),
    db: Session = Depends(get_db),
) -> PaymentActionOut:
    res = reverse_payment(db, payment_id=payment_id, reason=body.reason, user=user)
    return PaymentActionOut(**res)
