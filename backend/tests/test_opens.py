from collections.abc import Iterator
from datetime import UTC, datetime

import pytest
import time_machine
from fastapi import FastAPI
from httpx import AsyncClient, Response
from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import SlidingWindowLimiter
from app.models import Calendar, OpenCount, Track
from tests.helpers import client_from
from tests.test_ratings import creator_of, seed, track_on

# Noon UTC on December 3: days 1 to 3 are open in Montreal, day 4 already in Kiritimati (UTC+14).
NOW = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)
SLUG = "Opened000001"
EMPTY_SCORES = {"count": 0, "average": None, "distribution": [0, 0, 0, 0, 0]}


@pytest.fixture(autouse=True)
def frozen_clock() -> Iterator[None]:
    with time_machine.travel(NOW, tick=False):
        yield


async def report(
    http: AsyncClient, days: object, slug: str = SLUG, tz: str = "America/Montreal"
) -> Response:
    return await http.post(f"/api/c/{slug}/opens", params={"tz": tz}, json={"days": days})


async def opens_by_day(db: AsyncSession, calendar: Calendar) -> dict[int | None, int]:
    rows = await db.execute(
        select(Track.day, OpenCount.opens)
        .join(OpenCount, OpenCount.track_id == Track.id)
        .where(Track.calendar_id == calendar.id)
    )
    return dict(rows.all())


def test_an_open_count_holds_nothing_about_who_opened() -> None:
    assert set(OpenCount.__table__.columns.keys()) == {"track_id", "opens"}


async def test_each_report_adds_one_open_per_day_and_sets_no_cookie(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db, SLUG)
    first = await report(client_from(app, "203.0.113.30"), [1, 2, 2])
    assert first.status_code == 204
    assert "set-cookie" not in first.headers
    assert (await report(client_from(app, "203.0.113.31"), [1])).status_code == 204
    assert await opens_by_day(db, calendar) == {1: 2, 2: 1}


async def test_locked_days_empty_days_and_days_past_the_end_are_not_counted(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db, SLUG)
    friend = client_from(app, "203.0.113.32")
    assert (await report(friend, [3, 4, 5, 6, 31])).status_code == 204
    assert await opens_by_day(db, calendar) == {}
    # Like viewing, a day opens at midnight in the friend's own zone.
    assert (await report(friend, [4], tz="Pacific/Kiritimati")).status_code == 204
    assert await opens_by_day(db, calendar) == {4: 1}


async def test_malformed_reports_are_refused(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db, SLUG)
    friend = client_from(app, "203.0.113.33")
    for days in ([], [0], [32], ["1"], [True], [1.5], None, list(range(1, 33))):
        assert (await report(friend, days)).status_code == 422, days
    assert (await db.scalars(select(OpenCount))).all() == []


async def test_drafts_and_cross_site_reports_are_refused(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db, "DraftOpened1", "draft")
    await seed(db, SLUG)
    friend = client_from(app, "203.0.113.34")
    draft = await report(friend, [1], slug="DraftOpened1")
    assert (draft.status_code, draft.json()["error"]) == (404, "unavailable")
    friend.headers["origin"] = "https://evil.example"
    assert (await report(friend, [1])).status_code == 403
    assert (await db.scalars(select(OpenCount))).all() == []


async def test_the_creator_opening_their_own_calendar_is_not_counted(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db, SLUG)
    other = await seed(db, "Opened000002")
    creator = await creator_of(app, db, calendar, "198.51.100.30")
    assert (await report(creator, [1])).status_code == 204
    assert await opens_by_day(db, calendar) == {}
    # Someone else's calendar counts like any friend's visit.
    assert (await report(creator, [1], slug="Opened000002")).status_code == 204
    assert await opens_by_day(db, other) == {1: 1}


async def test_reports_are_rate_limited(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db, SLUG)
    app.state.open_limiter = SlidingWindowLimiter(limit=2, window_seconds=60)
    friend = client_from(app, "203.0.113.35")
    statuses = [(await report(friend, [1])).status_code for _ in range(3)]
    assert statuses == [204, 204, 429]


async def test_creators_see_opens_beside_ratings_and_lose_them_with_the_song(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db, SLUG)
    creator = await creator_of(app, db, calendar, "198.51.100.31")
    for index, days in enumerate(([1, 2], [1], [1, 4])):
        friend = client_from(app, f"203.0.113.{40 + index}")
        assert (await report(friend, days, tz="Pacific/Kiritimati")).status_code == 204
    rated = await client_from(app, "203.0.113.43").put(
        f"/api/c/{SLUG}/ratings/2", params={"tz": "America/Montreal"}, json={"score": 4}
    )
    assert rated.status_code == 204

    body = (await creator.get(f"/api/calendars/{calendar.id}/stats")).json()
    first, second, fourth = [await track_on(db, calendar, day) for day in (1, 2, 4)]
    assert (body["opens"], body["listeners"]) == (5, 1)
    assert body["tracks"] == [
        {"track_id": first.id, "opens": 3, **EMPTY_SCORES},
        {
            "track_id": second.id,
            "opens": 1,
            "count": 1,
            "average": 4.0,
            "distribution": [0, 0, 0, 1, 0],
        },
        {"track_id": fourth.id, "opens": 1, **EMPTY_SCORES},
    ]

    await db.execute(delete(Track).where(Track.id == first.id))
    await db.commit()
    after = (await creator.get(f"/api/calendars/{calendar.id}/stats")).json()
    assert after["opens"] == 2
    assert [row["track_id"] for row in after["tracks"]] == [second.id, fourth.id]
