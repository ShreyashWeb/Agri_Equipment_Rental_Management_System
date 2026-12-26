"""Enforce immutable payments (reversals only) and separate tool deposits until check-in.

Revision ID: 0002_payments_and_deposits
Revises: 0001_initial_schema
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa

revision = "0002_payments_and_deposits"
down_revision = "0001_initial_schema"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # 1. Immutable payments + reversal entries
    op.add_column("payments", sa.Column("reverses_payment_id", sa.BigInteger(), nullable=True))
    op.add_column("payments", sa.Column("reason", sa.Text(), nullable=True))
    op.create_foreign_key(
        "fk_payments_reverses_payment_id_payments",
        "payments",
        "payments",
        ["reverses_payment_id"],
        ["id"],
    )
    op.create_unique_constraint("uq_payments_reverses_payment_id", "payments", ["reverses_payment_id"])
    op.drop_constraint("ck_payments_amount_positive", "payments", type_="check")
    op.create_check_constraint(
        "ck_payments_payment_or_reversal_valid",
        "payments",
        "(reverses_payment_id IS NULL AND amount_paise > 0) OR "
        "(reverses_payment_id IS NOT NULL AND amount_paise < 0 "
        "AND reason IS NOT NULL AND length(trim(reason)) > 0)",
    )
    op.create_check_constraint(
        "ck_payments_no_self_reversal",
        "payments",
        "reverses_payment_id IS NULL OR reverses_payment_id <> id",
    )
    op.execute(
        """
        CREATE OR REPLACE FUNCTION reject_payment_mutation() RETURNS trigger AS $$
        BEGIN
            RAISE EXCEPTION 'Payment records cannot be edited or deleted; create a reversal entry instead';
        END;
        $$ LANGUAGE plpgsql;
        """
    )
    op.execute(
        """
        CREATE TRIGGER trg_payments_immutable
        BEFORE UPDATE OR DELETE ON payments
        FOR EACH ROW EXECUTE FUNCTION reject_payment_mutation();
        """
    )

    # 2. Tool deposits tracked separately from dues until check-in
    op.add_column(
        "tool_rentals",
        sa.Column("deposit_status", sa.Text(), server_default=sa.text("'held'"), nullable=False),
    )
    op.add_column(
        "tool_rentals",
        sa.Column("deposit_applied_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.add_column("tool_rentals", sa.Column("settled_at", sa.DateTime(timezone=True), nullable=True))
    op.create_index("ix_tool_rentals_deposit_status", "tool_rentals", ["deposit_status"])
    op.drop_constraint("ck_tool_rentals_money_not_negative", "tool_rentals", type_="check")
    op.create_check_constraint(
        "ck_tool_rentals_money_not_negative",
        "tool_rentals",
        "deposit_paise >= 0 AND damage_paise >= 0 AND late_fee_paise >= 0 "
        "AND deposit_applied_paise >= 0 AND refund_paise >= 0",
    )
    op.create_check_constraint(
        "ck_tool_rentals_deposit_status_valid",
        "tool_rentals",
        "deposit_status IN ('held', 'settled')",
    )
    op.create_check_constraint(
        "ck_tool_rentals_deposit_settled_on_checkin",
        "tool_rentals",
        "(in_at IS NULL AND deposit_status = 'held' AND deposit_applied_paise = 0 "
        "AND refund_paise = 0 AND settled_at IS NULL) OR "
        "(in_at IS NOT NULL AND deposit_status = 'settled' AND settled_at IS NOT NULL "
        "AND deposit_applied_paise + refund_paise = deposit_paise)",
    )


def downgrade() -> None:
    op.drop_constraint("ck_tool_rentals_deposit_settled_on_checkin", "tool_rentals", type_="check")
    op.drop_constraint("ck_tool_rentals_deposit_status_valid", "tool_rentals", type_="check")
    op.drop_constraint("ck_tool_rentals_money_not_negative", "tool_rentals", type_="check")
    op.create_check_constraint(
        "ck_tool_rentals_money_not_negative",
        "tool_rentals",
        "deposit_paise >= 0 AND damage_paise >= 0 AND late_fee_paise >= 0 AND refund_paise >= 0",
    )
    op.drop_index("ix_tool_rentals_deposit_status", table_name="tool_rentals")
    op.drop_column("tool_rentals", "settled_at")
    op.drop_column("tool_rentals", "deposit_applied_paise")
    op.drop_column("tool_rentals", "deposit_status")

    op.execute("DROP TRIGGER IF EXISTS trg_payments_immutable ON payments")
    op.execute("DROP FUNCTION IF EXISTS reject_payment_mutation()")
    op.drop_constraint("ck_payments_no_self_reversal", "payments", type_="check")
    op.drop_constraint("ck_payments_payment_or_reversal_valid", "payments", type_="check")
    op.create_check_constraint("ck_payments_amount_positive", "payments", "amount_paise > 0")
    op.drop_constraint("uq_payments_reverses_payment_id", "payments", type_="unique")
    op.drop_constraint("fk_payments_reverses_payment_id_payments", "payments", type_="foreignkey")
    op.drop_column("payments", "reason")
    op.drop_column("payments", "reverses_payment_id")
