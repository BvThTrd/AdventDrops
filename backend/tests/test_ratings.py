import secrets
from collections.abc import Iterator
from datetime import UTC, date, datetime, timedelta

import pytest
import time_machine
from fastapi import FastAPI
from httpx import AsyncClient, Response
from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.creator_sessions import COOKIE_NAME as SESSION_COOKIE
from app.auth.creator_sessions import hash_token
from app.core.rate_limit import SlidingWindowLimiter
from app.models import Calendar, CalendarAccess, CreatorSession, Rating, Track
from app.ratings.listeners import COOKIE_NAME
from tests.helpers import client_from

NOW = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)
MONTREAL = {"tz": "America/Montreal"}


@pytest.fixture(autouse=True)
def frozen_clock() -> Iterator[None]:
    with time_machine.travel(NOW, tick=False):
        yield


async def seed(db: AsyncSession, slug: str = "Rated0000001", status: str = "published") -> Calendar:
    calendar = Calendar(
        slug=slug,
        title="Noel",
        from_name="Kiki",
        start_date=date(2026, 12, 1),
        day_count=5,
        status=status,
    )
    db.add(calendar)
    await db.flush()
    for day in (1, 2, 4):
        db.add(
            Track(
                calendar_id=calendar.id,
                day=day,
                source_url=f"https://www.deezer.com/track/{day}",
                source_platform="deezer",
                title=f"Song {day}",
                artist="Artist",
                links={},
            )
        )
    await db.commit()
    return calendar


async def track_on(db: AsyncSession, calendar: Calendar, day: int) -> Track:
    track = await db.scalar(select(Track).where(Track.calendar_id == calendar.id, Track.day == day))
    assert track is not None
    return track


async def creator_of(app: FastAPI, db: AsyncSession, calendar: Calendar, ip: str) -> AsyncClient:
    token = secrets.token_urlsafe(32)
    session = CreatorSession(id_hash=hash_token(token), expires_at=NOW + timedelta(days=1))
    db.add(session)
    await db.flush()
    db.add(CalendarAccess(session_id=session.id, calendar_id=calendar.id))
    await db.commit()
    http = client_from(app, ip)
    http.cookies.set(SESSION_COOKIE, token)
    return http


async def rate(http: AsyncClient, day: int, score: object, slug: str = "Rated0000001") -> Response:
    return await http.put(f"/api/c/{slug}/ratings/{day}", params=MONTREAL, json={"score": score})


async def test_friends_rate_open_days_and_change_their_mind(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db)
    friend = client_from(app, "203.0.113.10")

    untouched = await friend.get("/api/c/Rated0000001/ratings")
    assert untouched.json() == {"ratings": {}}
    assert "set-cookie" not in untouched.headers

    first = await rate(friend, 2, 4)
    assert first.status_code == 204
    cookie = first.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE_NAME}=")
    for attribute in ("HttpOnly", "Path=/", "SameSite=lax", "Secure"):
        assert attribute in cookie
    token = friend.cookies[COOKIE_NAME]

    second = await rate(friend, 2, 5)
    assert second.status_code == 204
    assert "set-cookie" not in second.headers
    assert (await friend.get("/api/c/Rated0000001/ratings")).json() == {"ratings": {"2": 5}}

    stored = (await db.scalars(select(Rating))).one()
    song = await track_on(db, calendar, 2)
    assert (stored.track_id, stored.score) == (song.id, 5)
    assert token not in stored.listener_hash
    assert len(stored.listener_hash) == 64


async def test_only_open_days_with_a_song_take_a_score(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    friend = client_from(app, "203.0.113.11")
    refused = {
        4: (409, "not_open"),
        3: (404, "no_song"),
        6: (404, "no_song"),
    }
    for day, (status, code) in refused.items():
        response = await rate(friend, day, 3)
        assert (response.status_code, response.json()["error"]) == (status, code)
        assert "set-cookie" not in response.headers
    for day in (0, 32):
        assert (await rate(friend, day, 3)).status_code == 422
    for score in (0, 6, "5", 4.5, True, None):
        assert (await rate(friend, 1, score)).status_code == 422
    # Like viewing, a day opens at midnight in the friend's own zone.
    early = await friend.put(
        "/api/c/Rated0000001/ratings/4", params={"tz": "Pacific/Kiritimati"}, json={"score": 3}
    )
    assert early.status_code == 204


async def test_unpublished_and_cross_site_ratings_are_refused(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db, "DraftRated01", "draft")
    await seed(db)
    friend = client_from(app, "203.0.113.12")
    draft = await rate(friend, 1, 5, slug="DraftRated01")
    assert (draft.status_code, draft.json()["error"]) == (404, "unavailable")
    friend.headers["origin"] = "https://evil.example"
    assert (await rate(friend, 1, 5)).status_code == 403
    assert (await db.scalars(select(Rating))).all() == []


async def test_each_browser_has_one_voice_per_song_and_cannot_be_linked_across_calendars(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    first = await seed(db)
    other = await seed(db, "Rated0000002")
    friend = client_from(app, "203.0.113.13")
    neighbour = client_from(app, "203.0.113.14")
    assert (await rate(friend, 1, 5)).status_code == 204
    assert (await rate(friend, 1, 2, slug="Rated0000002")).status_code == 204
    assert (await rate(neighbour, 1, 3)).status_code == 204

    rows = (await db.scalars(select(Rating))).all()
    assert len(rows) == 3
    song = await track_on(db, first, 1)
    other_song = await track_on(db, other, 1)
    on_first = {row.listener_hash for row in rows if row.track_id == song.id}
    on_other = {row.listener_hash for row in rows if row.track_id == other_song.id}
    assert len(on_first) == 2
    assert on_first.isdisjoint(on_other)


async def test_new_browsers_per_address_are_capped_but_returning_ones_are_not(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    app.state.listener_limiter = SlidingWindowLimiter(limit=2, window_seconds=3600)
    regular = client_from(app, "203.0.113.15")
    assert (await rate(regular, 1, 4)).status_code == 204
    assert (await rate(client_from(app, "203.0.113.15"), 1, 4)).status_code == 204
    capped = await rate(client_from(app, "203.0.113.15"), 1, 4)
    assert (capped.status_code, capped.json()["error"]) == (429, "rate_limited")
    assert (await rate(regular, 2, 5)).status_code == 204


async def test_rating_writes_are_rate_limited(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    app.state.rating_limiter = SlidingWindowLimiter(limit=3, window_seconds=60)
    friend = client_from(app, "203.0.113.16")
    statuses = [(await rate(friend, 1, score)).status_code for score in (1, 2, 3, 4)]
    assert statuses == [204, 204, 204, 429]


async def test_creators_see_counts_and_averages_that_follow_the_song(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db)
    creator = await creator_of(app, db, calendar, "198.51.100.20")
    stranger = await creator_of(app, db, await seed(db, "Rated0000003"), "198.51.100.21")
    empty = await creator.get(f"/api/calendars/{calendar.id}/stats")
    assert empty.json() == {
        "opens": 0,
        "listeners": 0,
        "overall": {"count": 0, "average": None, "distribution": [0, 0, 0, 0, 0]},
        "tracks": [],
    }

    friends = [client_from(app, f"203.0.113.{20 + index}") for index in range(3)]
    for friend, scores in zip(friends, ((5, 4), (5, 2), (4, None)), strict=True):
        for day, score in zip((1, 2), scores, strict=True):
            if score is not None:
                assert (await rate(friend, day, score)).status_code == 204

    body = (await creator.get(f"/api/calendars/{calendar.id}/stats")).json()
    first, second = await track_on(db, calendar, 1), await track_on(db, calendar, 2)
    assert body["listeners"] == 3
    assert body["overall"] == {"count": 5, "average": 4.0, "distribution": [0, 1, 0, 2, 2]}
    assert body["tracks"] == [
        {
            "track_id": first.id,
            "opens": 0,
            "count": 3,
            "average": 4.67,
            "distribution": [0, 0, 0, 1, 2],
        },
        {
            "track_id": second.id,
            "opens": 0,
            "count": 2,
            "average": 3.0,
            "distribution": [0, 1, 0, 1, 0],
        },
    ]
    assert (await stranger.get(f"/api/calendars/{calendar.id}/stats")).status_code == 404

    await db.execute(update(Track).where(Track.id == first.id).values(day=5))
    await db.commit()
    moved = await friends[2].get("/api/c/Rated0000001/ratings")
    assert moved.json() == {"ratings": {"5": 4}}

    await db.execute(delete(Track).where(Track.id == first.id))
    await db.commit()
    after = (await creator.get(f"/api/calendars/{calendar.id}/stats")).json()
    assert after["overall"]["count"] == 2
    assert [row["track_id"] for row in after["tracks"]] == [second.id]
