"""Add fleet partner ownership/split fields on resources and start_photo_url on job_records.

Revision ID: 0004_fleet_partner_and_lockout
Revises: 0003_operator_location
Create Date: 2026-12-27
"""
from alembic import op
import sqlalchemy as sa

revision = "0004_fleet_partner_and_lockout"
down_revision = "0003_operator_location"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "resources",
        sa.Column("owner_type", sa.Text(), nullable=False, server_default=sa.text("'company'")),
    )
    op.add_column("resources", sa.Column("partner_name", sa.Text(), nullable=True))
    op.add_column(
        "resources",
        sa.Column("partner_share_pct", sa.Numeric(5, 2), nullable=False, server_default=sa.text("0")),
    )
    op.add_column(
        "resources",
        sa.Column("lease_mode", sa.Text(), nullable=False, server_default=sa.text("'full_service'")),
    )
    op.create_check_constraint(
        "ck_resources_owner_type_valid", "resources", "owner_type IN ('company', 'partner')"
    )
    op.create_check_constraint(
        "ck_resources_lease_mode_valid", "resources", "lease_mode IN ('full_service', 'dry_lease')"
    )
    op.create_check_constraint(
        "ck_resources_partner_share_valid", "resources", "partner_share_pct >= 0 AND partner_share_pct <= 100"
    )

    op.add_column("job_records", sa.Column("start_photo_url", sa.Text(), nullable=True))


def downgrade() -> None:
    op.drop_column("job_records", "start_photo_url")
    op.drop_constraint("ck_resources_partner_share_valid", "resources", type_="check")
    op.drop_constraint("ck_resources_lease_mode_valid", "resources", type_="check")
    op.drop_constraint("ck_resources_owner_type_valid", "resources", type_="check")
    op.drop_column("resources", "lease_mode")
    op.drop_column("resources", "partner_share_pct")
    op.drop_column("resources", "partner_name")
    op.drop_column("resources", "owner_type")
