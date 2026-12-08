import string
from datetime import UTC, date, datetime, time, timedelta
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError

from app.models import Calendar

_ZONE_CHARACTERS = frozenset(string.ascii_letters + string.digits + "_+-/")
UTC_ZONE = ZoneInfo("UTC")


def zone_or_none(name: str | None) -> ZoneInfo | None:
    if not name or len(name) > 64 or not set(name) <= _ZONE_CHARACTERS:
        return None
    segments = name.split("/")
    if len(segments) > 3 or not all(segments):
        return None
    try:
        return ZoneInfo(name)
    except (ZoneInfoNotFoundError, ValueError):
        return None


def calendar_zone(calendar: Calendar, requested: str | None) -> ZoneInfo:
    """The friend's own zone, unless the creator fixed one; UTC when nothing valid is given."""
    if calendar.unlock_mode == "fixed":
        return zone_or_none(calendar.fixed_tz) or UTC_ZONE
    return zone_or_none(requested) or UTC_ZONE


def unlock_at(start: date, day: int, zone: ZoneInfo) -> datetime:
    """Local midnight of the tile's date, as a UTC instant.

    A midnight skipped by a DST jump resolves to the first instant after the gap.
    """
    local_midnight = datetime.combine(start + timedelta(days=day - 1), time(0, 0), tzinfo=zone)
    return local_midnight.astimezone(UTC)
