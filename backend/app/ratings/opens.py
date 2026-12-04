"""How many browsers opened each song: one number per song, nothing about who opened it."""

from collections.abc import Iterable
from datetime import datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.unlock import unlock_at
from app.models import Calendar, OpenCount, Track


async def count(
    db: AsyncSession, calendar: Calendar, days: Iterable[int], zone: ZoneInfo, now: datetime
) -> int:
    """Adds one open to the song of each day that is open in the friend's zone. Days still locked,
    past the end or without a song are skipped. Returns how many songs were counted."""
    open_days = {
        day
        for day in days
        if day <= calendar.day_count and now >= unlock_at(calendar.start_date, day, zone)
    }
    if not open_days:
        return 0
    track_ids = (
        await db.scalars(
            select(Track.id).where(Track.calendar_id == calendar.id, Track.day.in_(open_days))
        )
    ).all()
    for track_id in track_ids:
        await db.execute(
            insert(OpenCount)
            .values(track_id=track_id, opens=1)
            .on_conflict_do_update(
                index_elements=[OpenCount.track_id], set_={"opens": OpenCount.opens + 1}
            )
        )
    return len(track_ids)


async def per_track(db: AsyncSession, calendar_id: int) -> dict[int, int]:
    rows = await db.execute(
        select(OpenCount.track_id, OpenCount.opens)
        .join(Track, Track.id == OpenCount.track_id)
        .where(Track.calendar_id == calendar_id)
    )
    return dict(rows.all())
