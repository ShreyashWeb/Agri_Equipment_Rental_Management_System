"""Shared column helpers."""
from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, func
from sqlalchemy.orm import mapped_column


def now_ts():
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


def tstz(nullable: bool = True):
    return mapped_column(DateTime(timezone=True), nullable=nullable)


def one_of(column: str, values: tuple[str, ...], name: str | None = None) -> CheckConstraint:
    """CHECK (column IN (...)). Text + CHECK is easier to migrate than native enums."""
    quoted = ", ".join(f"'{v}'" for v in values)
    return CheckConstraint(f"{column} IN ({quoted})", name=name or f"{column}_valid")


__all__ = ["now_ts", "tstz", "one_of", "datetime"]
