from datetime import UTC, date, datetime

import time_machine
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.rate_limit import SlidingWindowLimiter
from app.models import Calendar, Report, Track
from tests.helpers import client_from

NOW = datetime(2026, 12, 3, 12, 0, tzinfo=UTC)


async def seed(db: AsyncSession, slug: str = "PubLic000001", status: str = "published") -> Calendar:
    calendar = Calendar(
        slug=slug,
        title="Noel",
        from_name="John",
        message="Hello",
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
                links={
                    "deezer": {
                        "url": f"https://www.deezer.com/track/{day}",
                        "badge": "exact",
                        "method": "source",
                        "id": str(day),
                    }
                },
            )
        )
    await db.commit()
    return calendar


async def test_friends_see_only_unlocked_days(client: AsyncClient, db: AsyncSession) -> None:
    await seed(db)
    with time_machine.travel(NOW, tick=False):
        response = await client.get("/api/c/PubLic000001", params={"tz": "America/Montreal"})
    assert response.status_code == 200
    assert response.headers["cache-control"] == "no-store"
    body = response.json()
    assert body["timezone"] == "America/Montreal"
    assert [tile["state"] for tile in body["tiles"]] == ["unlocked"] * 3 + ["locked"] * 2
    assert body["tiles"][0]["track"]["title"] == "Song 1"
    assert body["tiles"][2]["track"] is None
    assert "track" not in body["tiles"][3]
    assert "Song 4" not in response.text


async def test_unavailable_calendars_look_the_same(client: AsyncClient, db: AsyncSession) -> None:
    await seed(db, "DraftCal0001", "draft")
    await seed(db, "Disabled0001", "disabled")
    bodies = []
    for slug in ("DraftCal0001", "Disabled0001", "NoSuchCal001"):
        response = await client.get(f"/api/c/{slug}")
        assert response.status_code == 404
        bodies.append({k: v for k, v in response.json().items() if k != "request_id"})
    assert (
        bodies[0]
        == bodies[1]
        == bodies[2]
        == {
            "error": "unavailable",
            "message": "This calendar is not available.",
        }
    )


async def test_bad_time_zones_fall_back_to_utc(client: AsyncClient, db: AsyncSession) -> None:
    await seed(db)
    response = await client.get("/api/c/PubLic000001", params={"tz": "../../etc/passwd"})
    assert response.json()["timezone"] == "UTC"


async def test_reminders_file(client: AsyncClient, db: AsyncSession) -> None:
    await seed(db)
    response = await client.get(
        "/api/c/PubLic000001/reminders.ics", params={"tz": "America/Montreal", "lang": "fr"}
    )
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/calendar")
    text = response.text
    assert text.count("BEGIN:VEVENT") == 5
    assert "DTSTART:20261201T130000Z" in text
    assert "SUMMARY:Jour 1 : Noel" in text
    assert "https://testserver/c/PubLic000001" in text


async def test_reports_are_stored_without_the_ip(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar = await seed(db)
    reporter = client_from(app, "203.0.113.200")
    response = await reporter.post(
        "/api/c/PubLic000001/report", json={"reason": "spam", "details": "Not music"}
    )
    assert response.status_code == 204
    stored = (await db.scalars(select(Report))).one()
    assert (stored.calendar_id, stored.reason, stored.status) == (calendar.id, "spam", "open")
    assert "203.0.113.200" not in stored.ip_hash
    assert len(stored.ip_hash) == 64

    invalid = await reporter.post("/api/c/PubLic000001/report", json={"reason": "boring"})
    assert invalid.status_code == 422
    reporter.headers["origin"] = "https://evil.example"
    cross_site = await reporter.post("/api/c/PubLic000001/report", json={"reason": "spam"})
    assert cross_site.status_code == 403


async def test_reports_are_rate_limited(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    reporter = client_from(app, "203.0.113.201")
    statuses = [
        (await reporter.post("/api/c/PubLic000001/report", json={"reason": "other"})).status_code
        for _ in range(6)
    ]
    assert statuses == [204] * 5 + [429]


async def test_public_reads_are_rate_limited(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    app.state.public_limiter = SlidingWindowLimiter(limit=3, window_seconds=60)
    reader = client_from(app, "203.0.113.202")
    statuses = [(await reader.get("/api/c/PubLic000001")).status_code for _ in range(4)]
    assert statuses == [200, 200, 200, 429]
    other = client_from(app, "203.0.113.203")
    assert (await other.get("/api/c/PubLic000001")).status_code == 200


def test_sliding_window_forgets_idle_keys() -> None:
    limiter = SlidingWindowLimiter(limit=1, window_seconds=10, max_keys=2)
    assert limiter.allow("a", now=0)
    assert not limiter.allow("a", now=5)
    assert limiter.allow("a", now=11)
    for key in ("b", "c", "d"):
        limiter.allow(key, now=100)
    assert "a" not in limiter._hits


async def test_a_published_calendar_has_its_own_manifest(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    friend = client_from(app, "203.0.113.90")
    response = await friend.get("/api/c/PubLic000001/manifest.webmanifest")
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("application/manifest+json")
    body = response.json()
    assert body["name"] == "Noel"
    assert (body["start_url"], body["scope"], body["display"]) == (
        "/c/PubLic000001",
        "/c/PubLic000001",
        "standalone",
    )
    assert {icon["sizes"] for icon in body["icons"]} == {"192x192", "512x512"}
    assert [icon["purpose"] for icon in body["icons"] if "purpose" in icon] == ["maskable"]


async def test_no_manifest_for_a_draft_a_disabled_or_an_unknown_calendar(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db, slug="Draft0000001", status="draft")
    await seed(db, slug="Disab0000001", status="disabled")
    friend = client_from(app, "203.0.113.91")
    for slug in ("Draft0000001", "Disab0000001", "Nothere00001"):
        response = await friend.get(f"/api/c/{slug}/manifest.webmanifest")
        assert (response.status_code, response.json()["error"]) == (404, "unavailable")


async def test_only_a_published_calendar_page_links_its_manifest(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    await seed(db)
    await seed(db, slug="Draft0000002", status="draft")
    friend = client_from(app, "203.0.113.92")
    link = '<link rel="manifest" href="/api/c/PubLic000001/manifest.webmanifest">'
    assert link in (await friend.get("/c/PubLic000001")).text
    assert 'rel="manifest"' not in (await friend.get("/c/Draft0000002")).text
    assert 'rel="manifest"' not in (await friend.get("/")).text
