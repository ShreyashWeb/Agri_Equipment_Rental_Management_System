"""Initial schema (M0): all 28 tables, btree_gist + no_overlap, and service reference rows.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-26
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial_schema"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")

    # 1. Core / reference tables
    op.create_table(
        "users",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("firebase_uid", sa.Text(), nullable=False, unique=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("email", sa.Text(), nullable=True),
        sa.Column("role", sa.Text(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("role IN ('owner', 'manager', 'staff', 'operator')", name="ck_users_role_valid"),
    )

    op.create_table(
        "district_units",
        sa.Column("district", sa.Text(), primary_key=True),
        sa.Column("acres_per_bigha", sa.Numeric(6, 4), nullable=False),
        sa.CheckConstraint("acres_per_bigha > 0", name="ck_district_units_factor_positive"),
    )

    op.create_table(
        "villages",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("district", sa.Text(), sa.ForeignKey("district_units.district"), nullable=False),
        sa.Column("lat", sa.Numeric(9, 6), nullable=True),
        sa.Column("lng", sa.Numeric(9, 6), nullable=True),
        sa.Column("travel_minutes", sa.Integer(), nullable=True),
        sa.UniqueConstraint("name", "district", name="uq_villages_name_district"),
    )

    op.create_table(
        "services",
        sa.Column("code", sa.Text(), primary_key=True),
        sa.Column("name_en", sa.Text(), nullable=False),
        sa.Column("name_hi", sa.Text(), nullable=False),
        sa.Column("unit", sa.Text(), nullable=False),
        sa.Column("rate_paise", sa.Integer(), nullable=False),
        sa.Column("deposit_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("acres_per_hour", sa.Numeric(4, 2), nullable=True),
        sa.Column("required_kinds", postgresql.ARRAY(sa.Text()), server_default=sa.text("'{}'"), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
        sa.CheckConstraint(
            "code IN ('rotavator', 'seed_drill', 'harvester', 'straw_reaper', 'small_tool')",
            name="ck_services_code_valid",
        ),
        sa.CheckConstraint("unit IN ('hour', 'acre', 'day')", name="ck_services_unit_valid"),
        sa.CheckConstraint("rate_paise >= 0", name="ck_services_rate_not_negative"),
        sa.CheckConstraint("deposit_paise >= 0", name="ck_services_deposit_not_negative"),
        sa.CheckConstraint("acres_per_hour IS NULL OR acres_per_hour > 0", name="ck_services_speed_positive"),
    )

    op.create_table(
        "farmer_groups",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False, unique=True),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )

    op.create_table(
        "group_rates",
        sa.Column("group_id", sa.BigInteger(), sa.ForeignKey("farmer_groups.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("service", sa.Text(), sa.ForeignKey("services.code"), primary_key=True),
        sa.Column("rate_paise", sa.Integer(), nullable=False),
        sa.CheckConstraint("rate_paise >= 0", name="ck_group_rates_rate_not_negative"),
    )

    op.create_table(
        "farmers",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False),
        sa.Column("phone", sa.Text(), nullable=False, unique=True),
        sa.Column("whatsapp_number", sa.Text(), nullable=True, unique=True),
        sa.Column("village_id", sa.BigInteger(), sa.ForeignKey("villages.id"), nullable=False),
        sa.Column("group_id", sa.BigInteger(), sa.ForeignKey("farmer_groups.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("phone ~ '^[0-9]{10}$'", name="ck_farmers_phone_10_digits"),
        sa.CheckConstraint(
            "whatsapp_number IS NULL OR whatsapp_number ~ '^[0-9]{11,15}$'",
            name="ck_farmers_wa_digits",
        ),
    )
    op.create_index("ix_farmers_village_id", "farmers", ["village_id"])

    op.create_table(
        "fields",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("village_id", sa.BigInteger(), sa.ForeignKey("villages.id"), nullable=False),
        sa.Column("label", sa.Text(), nullable=False),
        sa.Column("area_acres", sa.Numeric(7, 2), nullable=False),
        sa.Column("entered_area", sa.Numeric(7, 2), nullable=False),
        sa.Column("entered_unit", sa.Text(), nullable=False),
        sa.Column("crop", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("area_acres > 0", name="ck_fields_area_positive"),
        sa.CheckConstraint("entered_unit IN ('acre', 'bigha')", name="ck_fields_entered_unit_valid"),
    )
    op.create_index("ix_fields_farmer_id", "fields", ["farmer_id"])

    op.create_table(
        "resources",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("type", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("name", sa.Text(), nullable=False, unique=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'available'"), nullable=False),
        sa.Column("engine_hours", sa.Numeric(8, 1), server_default=sa.text("0"), nullable=False),
        sa.Column("next_service_hours", sa.Numeric(8, 1), nullable=True),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True, unique=True),
        sa.CheckConstraint(
            "type IN ('tractor', 'implement', 'harvester', 'tool', 'operator')",
            name="ck_resources_type_valid",
        ),
        sa.CheckConstraint(
            "kind IN ('tractor', 'harvester', 'operator', 'rotavator', 'seed_drill', 'straw_reaper', 'sprayer', 'water_pump')",
            name="ck_resources_kind_valid",
        ),
        sa.CheckConstraint(
            "status IN ('available', 'breakdown', 'maintenance', 'retired')",
            name="ck_resources_status_valid",
        ),
        sa.CheckConstraint("engine_hours >= 0", name="ck_resources_engine_hours_not_negative"),
        sa.CheckConstraint("(type = 'operator') = (user_id IS NOT NULL)", name="ck_resources_operator_has_user"),
    )

    # 2. Bookings & resource reservations
    op.create_table(
        "bookings",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("field_id", sa.BigInteger(), sa.ForeignKey("fields.id"), nullable=True),
        sa.Column("service", sa.Text(), sa.ForeignKey("services.code"), nullable=False),
        sa.Column("channel", sa.Text(), server_default=sa.text("'web'"), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("start_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("end_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("travel_minutes", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("hours", sa.Numeric(5, 1), nullable=True),
        sa.Column("days", sa.Integer(), nullable=True),
        sa.Column("tool_kind", sa.Text(), nullable=True),
        sa.Column("acres_planned", sa.Numeric(7, 2), nullable=True),
        sa.Column("rate_paise", sa.Integer(), nullable=False),
        sa.Column("estimate_paise", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'confirmed'"), nullable=False),
        sa.Column("priority", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("priority_reason", sa.Text(), nullable=True),
        sa.Column("cancel_reason", sa.Text(), nullable=True),
        sa.Column("created_by", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'confirmed', 'in_progress', 'completed', 'cancelled')",
            name="ck_bookings_status_valid",
        ),
        sa.CheckConstraint("channel IN ('web', 'whatsapp', 'phone')", name="ck_bookings_channel_valid"),
        sa.CheckConstraint(
            "tool_kind IS NULL OR tool_kind IN ('sprayer', 'water_pump')",
            name="ck_bookings_tool_kind_valid",
        ),
        sa.CheckConstraint("end_at > start_at", name="ck_bookings_end_after_start"),
        sa.CheckConstraint("travel_minutes >= 0", name="ck_bookings_travel_not_negative"),
        sa.CheckConstraint("hours IS NULL OR hours > 0", name="ck_bookings_hours_positive"),
        sa.CheckConstraint("days IS NULL OR days > 0", name="ck_bookings_days_positive"),
        sa.CheckConstraint("rate_paise >= 0 AND estimate_paise >= 0", name="ck_bookings_money_not_negative"),
        sa.CheckConstraint("service = 'small_tool' OR field_id IS NOT NULL", name="ck_bookings_field_required"),
        sa.CheckConstraint("priority_reason IS NOT NULL OR priority = 0", name="ck_bookings_priority_needs_reason"),
    )
    op.create_index("ix_bookings_farmer_id", "bookings", ["farmer_id"])
    op.create_index("ix_bookings_status", "bookings", ["status"])

    op.create_table(
        "booking_resources",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id", ondelete="CASCADE"), nullable=False),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=False),
        sa.Column("period", postgresql.TSTZRANGE(), nullable=False),
        sa.Column("active", sa.Boolean(), server_default=sa.text("true"), nullable=False),
    )
    op.create_index("ix_booking_resources_booking_id", "booking_resources", ["booking_id"])
    op.create_index("ix_booking_resources_resource_id", "booking_resources", ["resource_id"])
    op.execute(
        "ALTER TABLE booking_resources ADD CONSTRAINT no_overlap "
        "EXCLUDE USING gist (resource_id WITH =, period WITH &&) WHERE (active)"
    )

    # 3. Field work, diesel, tools, maintenance
    op.create_table(
        "job_records",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id"), nullable=False, unique=True),
        sa.Column("operator_user_id", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("meter_start", sa.Numeric(8, 1), nullable=False),
        sa.Column("meter_end", sa.Numeric(8, 1), nullable=True),
        sa.Column("acres_done", sa.Numeric(7, 2), nullable=True),
        sa.Column("stuck_minutes", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("stuck_waived_minutes", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("stuck_waived_by", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("stuck_waived_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("photo_url", sa.Text(), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confirmed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("confirmed_by_name", sa.Text(), nullable=True),
        sa.CheckConstraint("meter_start >= 0", name="ck_job_records_meter_start_not_negative"),
        sa.CheckConstraint("meter_end IS NULL OR meter_end >= meter_start", name="ck_job_records_meter_end_not_below_start"),
        sa.CheckConstraint("acres_done IS NULL OR acres_done >= 0", name="ck_job_records_acres_not_negative"),
        sa.CheckConstraint("stuck_minutes >= 0", name="ck_job_records_stuck_not_negative"),
        sa.CheckConstraint(
            "stuck_waived_minutes >= 0 AND stuck_waived_minutes <= stuck_minutes",
            name="ck_job_records_waive_within_stuck",
        ),
    )

    op.create_table(
        "diesel_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=False),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id"), nullable=True),
        sa.Column("litres", sa.Numeric(6, 2), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("filled_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("by_user", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        sa.CheckConstraint("litres > 0", name="ck_diesel_logs_litres_positive"),
        sa.CheckConstraint("amount_paise >= 0", name="ck_diesel_logs_amount_not_negative"),
    )
    op.create_index("ix_diesel_logs_resource_id", "diesel_logs", ["resource_id"])

    op.create_table(
        "tool_rentals",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id"), nullable=False, unique=True),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=False),
        sa.Column("out_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("in_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("condition_out", sa.Text(), nullable=False),
        sa.Column("condition_in", sa.Text(), nullable=True),
        sa.Column("deposit_paise", sa.Integer(), nullable=False),
        sa.Column("deposit_mode", sa.Text(), nullable=False),
        sa.Column("damage_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("late_days", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("late_fee_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("refund_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("by_user_out", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("by_user_in", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.CheckConstraint("deposit_mode IN ('cash', 'upi')", name="ck_tool_rentals_deposit_mode_valid"),
        sa.CheckConstraint("due_at > out_at", name="ck_tool_rentals_due_after_out"),
        sa.CheckConstraint("in_at IS NULL OR in_at >= out_at", name="ck_tool_rentals_in_after_out"),
        sa.CheckConstraint(
            "deposit_paise >= 0 AND damage_paise >= 0 AND late_fee_paise >= 0 AND refund_paise >= 0",
            name="ck_tool_rentals_money_not_negative",
        ),
        sa.CheckConstraint("late_days >= 0", name="ck_tool_rentals_late_days_not_negative"),
    )

    op.create_table(
        "breakdowns",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=False),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id"), nullable=True),
        sa.Column("note", sa.Text(), nullable=False),
        sa.Column("reported_by", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("reported_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("repair_cost_paise", sa.Integer(), nullable=True),
        sa.CheckConstraint("repair_cost_paise IS NULL OR repair_cost_paise >= 0", name="ck_breakdowns_cost_not_negative"),
    )
    op.create_index("ix_breakdowns_resource_id", "breakdowns", ["resource_id"])

    op.create_table(
        "service_logs",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=False),
        sa.Column("engine_hours_at", sa.Numeric(8, 1), nullable=False),
        sa.Column("cost_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("note", sa.Text(), nullable=True),
        sa.Column("serviced_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("cost_paise >= 0", name="ck_service_logs_cost_not_negative"),
    )
    op.create_index("ix_service_logs_resource_id", "service_logs", ["resource_id"])

    op.create_table(
        "spare_parts",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False, unique=True),
        sa.Column("qty", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("min_qty", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("unit_cost_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.CheckConstraint("qty >= 0 AND min_qty >= 0 AND unit_cost_paise >= 0", name="ck_spare_parts_not_negative"),
    )

    # 4. Bills, payments, owner tracking
    op.create_table(
        "bills",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id"), nullable=False, unique=True),
        sa.Column("total_paise", sa.Integer(), nullable=False),
        sa.Column("paid_paise", sa.Integer(), server_default=sa.text("0"), nullable=False),
        sa.Column("due_paise", sa.Integer(), sa.Computed("total_paise - paid_paise", persisted=True), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'unpaid'"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("status IN ('unpaid', 'part_paid', 'paid')", name="ck_bills_status_valid"),
        sa.CheckConstraint("total_paise >= 0", name="ck_bills_total_not_negative"),
        sa.CheckConstraint("paid_paise >= 0 AND paid_paise <= total_paise", name="ck_bills_paid_within_total"),
    )
    op.create_index("ix_bills_farmer_id", "bills", ["farmer_id"])
    op.create_index("ix_bills_status", "bills", ["status"])

    op.create_table(
        "bill_lines",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("bill_id", sa.BigInteger(), sa.ForeignKey("bills.id", ondelete="CASCADE"), nullable=False),
        sa.Column("text", sa.Text(), nullable=False),
        sa.Column("qty", sa.Numeric(8, 2), nullable=True),
        sa.Column("unit", sa.Text(), nullable=True),
        sa.Column("rate_paise", sa.Integer(), nullable=True),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("sort", sa.Integer(), server_default=sa.text("0"), nullable=False),
    )
    op.create_index("ix_bill_lines_bill_id", "bill_lines", ["bill_id"])

    op.create_table(
        "payments",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("bill_id", sa.BigInteger(), sa.ForeignKey("bills.id"), nullable=False),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("mode", sa.Text(), nullable=False),
        sa.Column("reference", sa.Text(), nullable=True),
        sa.Column("received_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("by_user", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        sa.CheckConstraint("mode IN ('cash', 'upi', 'deposit')", name="ck_payments_mode_valid"),
        sa.CheckConstraint("amount_paise > 0", name="ck_payments_amount_positive"),
    )
    op.create_index("ix_payments_bill_id", "payments", ["bill_id"])

    op.create_table(
        "subsidy_claims",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("scheme", sa.Text(), nullable=False),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=True),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("status", sa.Text(), server_default=sa.text("'filed'"), nullable=False),
        sa.Column("filed_on", sa.Date(), nullable=True),
        sa.Column("note", sa.Text(), nullable=True),
        sa.CheckConstraint("amount_paise >= 0", name="ck_subsidy_claims_amount_not_negative"),
    )

    op.create_table(
        "loan_emis",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("lender", sa.Text(), nullable=False),
        sa.Column("resource_id", sa.BigInteger(), sa.ForeignKey("resources.id"), nullable=True),
        sa.Column("amount_paise", sa.Integer(), nullable=False),
        sa.Column("due_on", sa.Date(), nullable=False),
        sa.Column("paid_on", sa.Date(), nullable=True),
        sa.CheckConstraint("amount_paise > 0", name="ck_loan_emis_amount_positive"),
    )

    # 5. Chat, inbox, notifications, uploads, audit
    op.create_table(
        "inbox_items",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=True),
        sa.Column("phone", sa.Text(), nullable=True),
        sa.Column("text", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'open'"), nullable=False),
        sa.Column("handled_by", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("handled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("kind IN ('chat_handover', 'ai_error', 'missed_call', 'lead')", name="ck_inbox_items_kind_valid"),
        sa.CheckConstraint("status IN ('open', 'done')", name="ck_inbox_items_status_valid"),
    )
    op.create_index("ix_inbox_items_status", "inbox_items", ["status"])

    op.create_table(
        "chat_messages",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("wa_message_id", sa.Text(), nullable=True, unique=True),
        sa.Column("phone", sa.Text(), nullable=False),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=True),
        sa.Column("direction", sa.Text(), nullable=False),
        sa.Column("kind", sa.Text(), server_default=sa.text("'text'"), nullable=False),
        sa.Column("text", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("direction IN ('in', 'out')", name="ck_chat_messages_direction_valid"),
        sa.CheckConstraint("kind IN ('text', 'audio')", name="ck_chat_messages_kind_valid"),
    )
    op.create_index("ix_chat_messages_phone", "chat_messages", ["phone"])

    op.create_table(
        "chat_sessions",
        sa.Column("phone", sa.Text(), primary_key=True),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=True),
        sa.Column("draft", postgresql.JSONB(), nullable=True),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )

    op.create_table(
        "notifications",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("kind", sa.Text(), nullable=False),
        sa.Column("farmer_id", sa.BigInteger(), sa.ForeignKey("farmers.id"), nullable=False),
        sa.Column("booking_id", sa.BigInteger(), sa.ForeignKey("bookings.id"), nullable=True),
        sa.Column("bill_id", sa.BigInteger(), sa.ForeignKey("bills.id"), nullable=True),
        sa.Column("phone", sa.Text(), nullable=True),
        sa.Column("body", sa.Text(), nullable=False),
        sa.Column("template", sa.Text(), nullable=True),
        sa.Column("status", sa.Text(), server_default=sa.text("'queued'"), nullable=False),
        sa.Column("error", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("sent_at", sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "kind IN ('booking_confirmed', 'booking_changed', 'breakdown_delay', 'due_reminder', 'straw_reaper_suggestion')",
            name="ck_notifications_kind_valid",
        ),
        sa.CheckConstraint("status IN ('queued', 'sent', 'failed', 'skipped')", name="ck_notifications_status_valid"),
    )
    op.create_index("ix_notifications_farmer_id", "notifications", ["farmer_id"])
    op.create_index("ix_notifications_status", "notifications", ["status"])

    op.create_table(
        "uploads",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("name", sa.Text(), nullable=False, unique=True),
        sa.Column("content_type", sa.Text(), nullable=False),
        sa.Column("size_bytes", sa.Integer(), nullable=False),
        sa.Column("uploaded_by", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("content_type IN ('image/jpeg', 'image/png', 'image/webp')", name="ck_uploads_content_type_valid"),
        sa.CheckConstraint("size_bytes > 0", name="ck_uploads_size_positive"),
    )

    op.create_table(
        "audit_log",
        sa.Column("id", sa.BigInteger(), primary_key=True),
        sa.Column("user_id", sa.BigInteger(), sa.ForeignKey("users.id"), nullable=True),
        sa.Column("action", sa.Text(), nullable=False),
        sa.Column("entity", sa.Text(), nullable=False),
        sa.Column("entity_id", sa.BigInteger(), nullable=True),
        sa.Column("reason", sa.Text(), nullable=True),
        sa.Column("before", postgresql.JSONB(), nullable=True),
        sa.Column("after", postgresql.JSONB(), nullable=True),
        sa.Column("at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
    )
    op.create_index("ix_audit_log_action", "audit_log", ["action"])

    # Seed reference services (rates from 01_SCOPE.md; straw_reaper is editable by the office)
    services_table = sa.table(
        "services",
        sa.column("code", sa.Text()),
        sa.column("name_en", sa.Text()),
        sa.column("name_hi", sa.Text()),
        sa.column("unit", sa.Text()),
        sa.column("rate_paise", sa.Integer()),
        sa.column("deposit_paise", sa.Integer()),
        sa.column("acres_per_hour", sa.Numeric(4, 2)),
        sa.column("required_kinds", postgresql.ARRAY(sa.Text())),
    )
    op.bulk_insert(
        services_table,
        [
            {
                "code": "rotavator",
                "name_en": "Tractor + Rotavator",
                "name_hi": "ट्रैक्टर + रोटावेटर",
                "unit": "hour",
                "rate_paise": 100000,
                "deposit_paise": 0,
                "acres_per_hour": None,
                "required_kinds": ["tractor", "rotavator", "operator"],
            },
            {
                "code": "seed_drill",
                "name_en": "Seed Drill",
                "name_hi": "सीड ड्रिल",
                "unit": "acre",
                "rate_paise": 90000,
                "deposit_paise": 0,
                "acres_per_hour": 1.00,
                "required_kinds": ["tractor", "seed_drill", "operator"],
            },
            {
                "code": "harvester",
                "name_en": "Combine Harvester",
                "name_hi": "कम्बाइन हार्वेस्टर",
                "unit": "acre",
                "rate_paise": 200000,
                "deposit_paise": 0,
                "acres_per_hour": 1.00,
                "required_kinds": ["harvester", "operator"],
            },
            {
                "code": "straw_reaper",
                "name_en": "Tractor + Straw Reaper",
                "name_hi": "ट्रैक्टर + स्ट्रॉ रीपर",
                "unit": "acre",
                "rate_paise": 120000,
                "deposit_paise": 0,
                "acres_per_hour": 1.50,
                "required_kinds": ["tractor", "straw_reaper", "operator"],
            },
            {
                "code": "small_tool",
                "name_en": "Small Tool (Sprayer / Water Pump)",
                "name_hi": "छोटे उपकरण (स्प्रेयर / वॉटर पंप)",
                "unit": "day",
                "rate_paise": 30000,
                "deposit_paise": 100000,
                "acres_per_hour": None,
                "required_kinds": [],
            },
        ],
    )


def downgrade() -> None:
    for table in [
        "audit_log",
        "uploads",
        "notifications",
        "chat_sessions",
        "chat_messages",
        "inbox_items",
        "loan_emis",
        "subsidy_claims",
        "payments",
        "bill_lines",
        "bills",
        "spare_parts",
        "service_logs",
        "breakdowns",
        "tool_rentals",
        "diesel_logs",
        "job_records",
        "booking_resources",
        "bookings",
        "resources",
        "fields",
        "farmers",
        "group_rates",
        "farmer_groups",
        "services",
        "villages",
        "district_units",
        "users",
    ]:
        op.drop_table(table)
