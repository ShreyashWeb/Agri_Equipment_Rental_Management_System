"""Add operator check-in GPS location columns on resources and job_records.

Revision ID: 0003_operator_location
Revises: 0002_payments_and_deposits
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa

revision = "0003_operator_location"
down_revision = "0002_payments_and_deposits"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("resources", sa.Column("last_lat", sa.Numeric(9, 6), nullable=True))
    op.add_column("resources", sa.Column("last_lng", sa.Numeric(9, 6), nullable=True))
    op.add_column("resources", sa.Column("last_location_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("resources", sa.Column("last_location_stage", sa.Text(), nullable=True))
    op.add_column("resources", sa.Column("last_location_booking_id", sa.BigInteger(), nullable=True))
    op.create_check_constraint(
        "ck_resources_last_lat_valid", "resources", "last_lat IS NULL OR (last_lat >= -90 AND last_lat <= 90)"
    )
    op.create_check_constraint(
        "ck_resources_last_lng_valid", "resources", "last_lng IS NULL OR (last_lng >= -180 AND last_lng <= 180)"
    )
    op.create_check_constraint(
        "ck_resources_last_location_stage_valid",
        "resources",
        "last_location_stage IS NULL OR last_location_stage IN ('arriving', 'at_start')",
    )

    op.add_column("job_records", sa.Column("start_lat", sa.Numeric(9, 6), nullable=True))
    op.add_column("job_records", sa.Column("start_lng", sa.Numeric(9, 6), nullable=True))
    op.add_column("job_records", sa.Column("start_location_at", sa.DateTime(timezone=True), nullable=True))
    op.create_check_constraint(
        "ck_job_records_start_lat_valid", "job_records", "start_lat IS NULL OR (start_lat >= -90 AND start_lat <= 90)"
    )
    op.create_check_constraint(
        "ck_job_records_start_lng_valid", "job_records", "start_lng IS NULL OR (start_lng >= -180 AND start_lng <= 180)"
    )


def downgrade() -> None:
    op.drop_constraint("ck_job_records_start_lng_valid", "job_records", type_="check")
    op.drop_constraint("ck_job_records_start_lat_valid", "job_records", type_="check")
    op.drop_column("job_records", "start_location_at")
    op.drop_column("job_records", "start_lng")
    op.drop_column("job_records", "start_lat")

    op.drop_constraint("ck_resources_last_location_stage_valid", "resources", type_="check")
    op.drop_constraint("ck_resources_last_lng_valid", "resources", type_="check")
    op.drop_constraint("ck_resources_last_lat_valid", "resources", type_="check")
    op.drop_column("resources", "last_location_booking_id")
    op.drop_column("resources", "last_location_stage")
    op.drop_column("resources", "last_location_at")
    op.drop_column("resources", "last_lng")
    op.drop_column("resources", "last_lat")
