"""Bills, payments and owner tracking. All money is integer paise."""
from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import BigInteger, CheckConstraint, Computed, Date, ForeignKey, Integer, Numeric, Text, text as sa_text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base
from app.models._common import now_ts, one_of
from app.models.enums import BILL_STATUSES, PAYMENT_MODES


class Bill(Base):
    __tablename__ = "bills"
    __table_args__ = (
        one_of("status", BILL_STATUSES),
        CheckConstraint("total_paise >= 0", name="total_not_negative"),
        CheckConstraint("paid_paise >= 0 AND paid_paise <= total_paise", name="paid_within_total"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    farmer_id: Mapped[int] = mapped_column(ForeignKey("farmers.id"), index=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), unique=True)
    total_paise: Mapped[int] = mapped_column(Integer)
    paid_paise: Mapped[int] = mapped_column(Integer, server_default=sa_text("0"))
    due_paise: Mapped[int] = mapped_column(Integer, Computed("total_paise - paid_paise", persisted=True))
    status: Mapped[str] = mapped_column(Text, server_default=sa_text("'unpaid'"), index=True)
    created_at: Mapped[datetime] = now_ts()

    lines: Mapped[list["BillLine"]] = relationship(back_populates="bill", order_by="BillLine.sort")
    payments: Mapped[list["Payment"]] = relationship(back_populates="bill")


class BillLine(Base):
    __tablename__ = "bill_lines"

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bills.id", ondelete="CASCADE"), index=True)
    text: Mapped[str] = mapped_column(Text)
    qty: Mapped[Decimal | None] = mapped_column(Numeric(8, 2))
    unit: Mapped[str | None] = mapped_column(Text)
    rate_paise: Mapped[int | None] = mapped_column(Integer)
    amount_paise: Mapped[int] = mapped_column(Integer)  # may be negative (e.g. stuck time waived)
    sort: Mapped[int] = mapped_column(Integer, server_default=sa_text("0"))

    bill: Mapped[Bill] = relationship(back_populates="lines")


class Payment(Base):
    """Append-only ledger: rows are never edited or deleted (enforced by a DB trigger).
    Corrections are recorded as a negative reversal entry referencing the original payment."""
    __tablename__ = "payments"
    __table_args__ = (
        one_of("mode", PAYMENT_MODES),
        CheckConstraint(
            "(reverses_payment_id IS NULL AND amount_paise > 0) OR "
            "(reverses_payment_id IS NOT NULL AND amount_paise < 0 "
            "AND reason IS NOT NULL AND length(trim(reason)) > 0)",
            name="payment_or_reversal_valid",
        ),
        CheckConstraint("reverses_payment_id IS NULL OR reverses_payment_id <> id", name="no_self_reversal"),
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    bill_id: Mapped[int] = mapped_column(ForeignKey("bills.id"), index=True)
    amount_paise: Mapped[int] = mapped_column(Integer)
    mode: Mapped[str] = mapped_column(Text)
    reference: Mapped[str | None] = mapped_column(Text)  # UPI reference
    reverses_payment_id: Mapped[int | None] = mapped_column(ForeignKey("payments.id"), unique=True)
    reason: Mapped[str | None] = mapped_column(Text)     # required on reversals
    received_at: Mapped[datetime] = now_ts()
    by_user: Mapped[int] = mapped_column(ForeignKey("users.id"))

    bill: Mapped[Bill] = relationship(back_populates="payments")


class SubsidyClaim(Base):
    __tablename__ = "subsidy_claims"
    __table_args__ = (CheckConstraint("amount_paise >= 0", name="amount_not_negative"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    scheme: Mapped[str] = mapped_column(Text)
    resource_id: Mapped[int | None] = mapped_column(ForeignKey("resources.id"))
    amount_paise: Mapped[int] = mapped_column(Integer)
    status: Mapped[str] = mapped_column(Text, server_default=sa_text("'filed'"))
    filed_on: Mapped[date | None] = mapped_column(Date)
    note: Mapped[str | None] = mapped_column(Text)


class LoanEmi(Base):
    __tablename__ = "loan_emis"
    __table_args__ = (CheckConstraint("amount_paise > 0", name="amount_positive"),)

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    lender: Mapped[str] = mapped_column(Text)
    resource_id: Mapped[int | None] = mapped_column(ForeignKey("resources.id"))
    amount_paise: Mapped[int] = mapped_column(Integer)
    due_on: Mapped[date] = mapped_column(Date)
    paid_on: Mapped[date | None] = mapped_column(Date)
