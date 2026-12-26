"""Time helpers. Store timestamptz (UTC); show Asia/Kolkata."""
from datetime import datetime, timezone
from typing import Annotated
from zoneinfo import ZoneInfo

from pydantic import AwareDatetime, PlainSerializer

IST = ZoneInfo("Asia/Kolkata")


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def to_ist(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        raise ValueError("naive datetime: every time must carry a timezone")
    return dt.astimezone(IST)


def ist_iso(dt: datetime) -> str:
    """ISO 8601 in Asia/Kolkata, e.g. 2027-06-20T06:00:00+05:30."""
    return to_ist(dt).isoformat()


# Use in response schemas: always serialised as +05:30.
IstDatetime = Annotated[datetime, PlainSerializer(ist_iso, return_type=str)]
# Use in request schemas: an offset is required (no naive times).
InputDatetime = AwareDatetime
