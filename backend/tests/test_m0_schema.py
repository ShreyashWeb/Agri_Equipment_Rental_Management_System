"""M0: the migration builds the full schema, and it can be rolled back and re-applied."""
from alembic import command
from sqlalchemy import inspect, text

from tests.conftest import alembic_config

EXPECTED_TABLES = {
    "users", "district_units", "villages", "services", "farmer_groups", "group_rates", "farmers", "fields",
    "resources", "bookings", "booking_resources", "job_records", "diesel_logs", "tool_rentals", "breakdowns",
    "service_logs", "spare_parts", "bills", "bill_lines", "payments", "subsidy_claims", "loan_emis",
    "inbox_items", "chat_messages", "chat_sessions", "notifications", "uploads", "audit_log",
}


def test_all_tables_exist(engine):
    tables = set(inspect(engine).get_table_names())
    assert EXPECTED_TABLES <= tables
    assert tables - EXPECTED_TABLES == {"alembic_version"}


def test_btree_gist_and_no_overlap_constraint(engine):
    with engine.connect() as conn:
        assert conn.execute(text("SELECT 1 FROM pg_extension WHERE extname = 'btree_gist'")).scalar() == 1
        definition = conn.execute(text(
            "SELECT pg_get_constraintdef(oid) FROM pg_constraint WHERE conname = 'no_overlap'"
        )).scalar()
    assert definition is not None
    assert "EXCLUDE USING gist" in definition
    assert "resource_id WITH =" in definition and "period WITH &&" in definition
    assert "WHERE (active)" in definition


def test_money_columns_are_integers(engine):
    insp = inspect(engine)
    for table, column in [("bills", "total_paise"), ("bills", "paid_paise"), ("bills", "due_paise"),
                          ("payments", "amount_paise"), ("bookings", "estimate_paise"),
                          ("diesel_logs", "amount_paise"), ("tool_rentals", "deposit_paise"),
                          ("tool_rentals", "deposit_applied_paise"), ("tool_rentals", "refund_paise")]:
        col = next(c for c in insp.get_columns(table) if c["name"] == column)
        assert col["type"].python_type is int, f"{table}.{column} must be integer paise"


def test_times_are_timestamptz(engine):
    with engine.connect() as conn:
        rows = conn.execute(text(
            "SELECT table_name, column_name FROM information_schema.columns "
            "WHERE table_schema = 'public' AND data_type = 'timestamp without time zone'"
        )).all()
    assert rows == [], f"naive timestamp columns found: {rows}"


def test_service_reference_data(engine):
    with engine.connect() as conn:
        rows = {r.code: r for r in conn.execute(text("SELECT * FROM services"))}
    assert set(rows) == {"rotavator", "seed_drill", "harvester", "straw_reaper", "small_tool"}
    assert (rows["rotavator"].unit, rows["rotavator"].rate_paise) == ("hour", 100000)
    assert (rows["seed_drill"].unit, rows["seed_drill"].rate_paise) == ("acre", 90000)
    assert (rows["harvester"].unit, rows["harvester"].rate_paise) == ("acre", 200000)
    assert (rows["small_tool"].unit, rows["small_tool"].rate_paise, rows["small_tool"].deposit_paise) == \
        ("day", 30000, 100000)
    assert rows["straw_reaper"].unit == "acre"
    assert rows["seed_drill"].required_kinds == ["tractor", "seed_drill", "operator"]
    assert rows["harvester"].required_kinds == ["harvester", "operator"]


def test_payments_immutable_trigger_exists(engine):
    with engine.connect() as conn:
        trig = conn.execute(text(
            "SELECT tgname FROM pg_trigger WHERE tgname = 'trg_payments_immutable' AND NOT tgisinternal"
        )).scalar()
    assert trig == "trg_payments_immutable"


def test_migration_downgrade_and_upgrade(engine, test_url):
    cfg = alembic_config(test_url)
    command.downgrade(cfg, "base")
    assert set(inspect(engine).get_table_names()) <= {"alembic_version"}
    command.upgrade(cfg, "head")
    assert EXPECTED_TABLES <= set(inspect(engine).get_table_names())
