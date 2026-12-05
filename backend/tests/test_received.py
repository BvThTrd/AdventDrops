from typing import Any

from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Keys
from app.models import Calendar
from tests.helpers import client_from, create_invite, join

CALENDAR = {"title": "Christmas songs", "from_name": "John", "start_date": "2026-12-01"}


async def signed_in(app: FastAPI, ip: str, code: str) -> AsyncClient:
    http = client_from(app, ip)
    assert (await join(http, code)).status_code == 200
    return http


async def published(http: AsyncClient, **overrides: Any) -> dict[str, Any]:
    created = await http.post("/api/calendars", json={**CALENDAR, **overrides})
    assert created.status_code == 201, created.text
    response = await http.post(f"/api/calendars/{created.json()['id']}/publish")
    assert response.status_code == 200, response.text
    return response.json()["calendar"]


async def received(http: AsyncClient) -> list[str]:
    response = await http.get("/api/my/received")
    assert response.status_code == 200, response.text
    return [item["title"] for item in response.json()]


async def test_a_calendar_opened_with_an_invite_follows_the_invite_to_another_browser(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, john_code = await create_invite(db, keys, uses=3)
    _, michelle_code = await create_invite(db, keys, uses=3)
    john = await signed_in(app, "198.51.100.60", john_code)
    first = await published(john, title="Christmas songs")
    second = await published(john, title="Winter mix", from_name="John and Michelle")

    phone = await signed_in(app, "198.51.100.61", michelle_code)
    assert await received(phone) == []
    assert (await phone.get(f"/api/c/{first['slug']}")).status_code == 200
    assert (await phone.get(f"/api/c/{second['slug']}")).status_code == 200

    laptop = await signed_in(app, "198.51.100.62", michelle_code)
    listed = (await laptop.get("/api/my/received")).json()
    assert [item["title"] for item in listed] == ["Winter mix", "Christmas songs"]
    assert listed[0] == {
        "slug": second["slug"],
        "title": "Winter mix",
        "from_name": "John and Michelle",
        "start_date": "2026-12-01",
        "day_count": 24,
        "opened_at": listed[0]["opened_at"],
    }

    # Opening it again puts it back on top, once.
    await laptop.get(f"/api/c/{first['slug']}")
    assert await received(phone) == ["Christmas songs", "Winter mix"]

    # Remove takes it off the list on every browser; its link brings it back.
    assert (await laptop.delete(f"/api/my/received/{first['slug']}")).status_code == 204
    assert await received(phone) == ["Winter mix"]
    await phone.get(f"/api/c/{first['slug']}")
    assert await received(laptop) == ["Christmas songs", "Winter mix"]


async def test_only_calendars_of_others_opened_with_an_invite_are_kept(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, john_code = await create_invite(db, keys, uses=3)
    _, michelle_code = await create_invite(db, keys, uses=3)
    john = await signed_in(app, "198.51.100.63", john_code)
    calendar = await published(john)

    # The creator checking their own share link has not received it.
    await john.get(f"/api/c/{calendar['slug']}")
    assert await received(john) == []

    # A friend without an invite leaves nothing on the server.
    friend = client_from(app, "198.51.100.64")
    assert (await friend.get(f"/api/c/{calendar['slug']}")).status_code == 200
    assert (await friend.get("/api/my/received")).status_code == 401

    michelle = await signed_in(app, "198.51.100.65", michelle_code)
    # Another site sending her browser to the calendar's address does not fill her list.
    cross_site = {"sec-fetch-site": "cross-site"}
    assert (await michelle.get(f"/api/c/{calendar['slug']}", headers=cross_site)).status_code == 200
    assert await received(michelle) == []
    await michelle.get(f"/api/c/{calendar['slug']}", headers={"sec-fetch-site": "same-origin"})
    assert await received(michelle) == ["Christmas songs"]

    # Unpublished or disabled, it leaves the list; published again, it is back.
    await john.post(f"/api/calendars/{calendar['id']}/unpublish")
    assert await received(michelle) == []
    await john.post(f"/api/calendars/{calendar['id']}/publish")
    assert await received(michelle) == ["Christmas songs"]
    stored = await db.get(Calendar, calendar["id"])
    assert stored is not None
    stored.status = "disabled"
    await db.commit()
    assert await received(michelle) == []

    # Someone else's list stays theirs: removing from it is a no-op for others.
    assert (await john.delete(f"/api/my/received/{calendar['slug']}")).status_code == 204
    stored.status = "published"
    await db.commit()
    assert await received(michelle) == ["Christmas songs"]
