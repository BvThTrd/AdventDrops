from collections import defaultdict
from datetime import datetime

from sqlalchemy import distinct, func, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Rating, Track
from app.schemas import CalendarRatingsOut, ScoreStats, TrackRatingsOut

SCORES = 5


async def save(db: AsyncSession, track_id: int, listener: str, score: int, now: datetime) -> None:
    await db.execute(
        insert(Rating)
        .values(track_id=track_id, listener_hash=listener, score=score, rated_at=now)
        .on_conflict_do_update(
            index_elements=[Rating.track_id, Rating.listener_hash],
            set_={"score": score, "rated_at": now},
        )
    )


async def mine(db: AsyncSession, calendar_id: int, listener: str) -> dict[int, int]:
    """This listener's scores by the day their song sits on now."""
    rows = await db.execute(
        select(Track.day, Rating.score)
        .join(Rating, Rating.track_id == Track.id)
        .where(
            Track.calendar_id == calendar_id,
            Track.day.is_not(None),
            Rating.listener_hash == listener,
        )
    )
    return {day: score for day, score in rows if day is not None}


def stats(distribution: list[int]) -> ScoreStats:
    count = sum(distribution)
    total = sum(score * votes for score, votes in enumerate(distribution, start=1))
    average = round(total / count, 2) if count else None
    return ScoreStats(count=count, average=average, distribution=distribution)


async def summary(db: AsyncSession, calendar_id: int) -> CalendarRatingsOut:
    rows = await db.execute(
        select(Rating.track_id, Rating.score, func.count())
        .join(Track, Track.id == Rating.track_id)
        .where(Track.calendar_id == calendar_id)
        .group_by(Rating.track_id, Rating.score)
    )
    per_track: defaultdict[int, list[int]] = defaultdict(lambda: [0] * SCORES)
    for track_id, score, votes in rows:
        per_track[track_id][score - 1] = votes
    listeners = await db.scalar(
        select(func.count(distinct(Rating.listener_hash)))
        .join(Track, Track.id == Rating.track_id)
        .where(Track.calendar_id == calendar_id)
    )
    overall = [sum(scores[index] for scores in per_track.values()) for index in range(SCORES)]
    return CalendarRatingsOut(
        listeners=listeners or 0,
        overall=stats(overall),
        tracks=[
            TrackRatingsOut(track_id=track_id, **stats(scores).model_dump())
            for track_id, scores in sorted(per_track.items())
        ],
    )
