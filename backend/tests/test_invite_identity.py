from datetime import timedelta

import time_machine
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.creator_sessions import COOKIE_NAME
from app.config import Keys
from app.models import CreatorSession, utcnow
from tests.helpers import client_from, create_invite, join, pow_solution

CALENDAR = {"title": "Noel 2026", "from_name": "John", "start_date": "2026-12-01"}


async def device(app: FastAPI, ip: str, code: str) -> AsyncClient:
    http = client_from(app, ip)
    response = await join(http, code)
    assert response.status_code == 200, response.text
    return http


async def test_calendars_follow_the_invite_to_another_device(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=2)
    laptop = await device(app, "203.0.113.30", code)
    draft = (await laptop.post("/api/calendars", json=CALENDAR)).json()

    phone = await device(app, "198.51.100.30", code)
    listed = (await phone.get("/api/my/calendars")).json()
    assert [calendar["id"] for calendar in listed] == [draft["id"]]
    renamed = await phone.patch(f"/api/calendars/{draft['id']}", json={"title": "Finished later"})
    assert renamed.status_code == 200
    assert (await laptop.get(f"/api/calendars/{draft['id']}")).json()["title"] == "Finished later"

    _, other_code = await create_invite(db, keys, uses=1, label="Someone else")
    stranger = await device(app, "192.0.2.30", other_code)
    assert (await stranger.get(f"/api/calendars/{draft['id']}")).status_code == 404
    assert (await stranger.get("/api/my/calendars")).json() == []


async def test_another_invite_asks_before_it_replaces_the_one_in_use(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    john, john_code = await create_invite(db, keys, uses=3, label="John")
    michelle, michelle_code = await create_invite(db, keys, uses=1, label="Michelle")
    browser = await device(app, "203.0.113.38", john_code)

    asked = await join(browser, michelle_code)
    assert asked.status_code == 409
    assert {key: asked.json()[key] for key in ("error", "current", "invite")} == {
        "error": "invite_switch",
        "current": "John",
        "invite": "Michelle",
    }
    # Until the person says yes, the browser stays on John: a new calendar counts on John.
    assert (await browser.post("/api/calendars", json=CALENDAR)).status_code == 201
    await db.refresh(john)
    await db.refresh(michelle)
    assert (john.uses_left, michelle.uses_left) == (2, 1)
    # Opening the invite already in use again asks nothing.
    assert (await join(browser, john_code)).status_code == 200

    switched = await join(browser, michelle_code, switch=True)
    assert switched.status_code == 200, switched.text
    assert (await browser.post("/api/calendars", json=CALENDAR)).status_code == 201
    await db.refresh(michelle)
    assert michelle.uses_left == 0


async def test_a_revoked_invite_in_use_is_replaced_without_asking(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    old, old_code = await create_invite(db, keys, uses=1, label="Old")
    _, new_code = await create_invite(db, keys, uses=1, label="New")
    browser = await device(app, "203.0.113.39", old_code)
    old.revoked_at = utcnow()
    await db.commit()
    assert (await join(browser, new_code)).status_code == 200


async def test_a_spent_invite_still_signs_its_owner_back_in(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=1)
    laptop = await device(app, "203.0.113.31", code)
    created = (await laptop.post("/api/calendars", json=CALENDAR)).json()

    phone = client_from(app, "198.51.100.31")
    rejoined = await join(phone, code)
    assert rejoined.json() == {
        "active": True,
        "can_create": False,
        "uses_left": 0,
        "has_invite": True,
    }
    assert [calendar["id"] for calendar in (await phone.get("/api/my/calendars")).json()] == [
        created["id"]
    ]
    refused = await phone.post("/api/calendars", json=CALENDAR)
    assert (refused.status_code, refused.json()["error"]) == (409, "invite_used_up")


async def test_spent_invites_without_calendars_and_revoked_invites_are_refused(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=1)
    laptop = await device(app, "203.0.113.32", code)
    created = (await laptop.post("/api/calendars", json=CALENDAR)).json()
    assert (await laptop.delete(f"/api/calendars/{created['id']}")).status_code == 204
    gone = await join(client_from(app, "198.51.100.32"), code)
    assert (gone.status_code, gone.json()["error"]) == (400, "invite_invalid")

    revoked, revoked_code = await create_invite(db, keys, uses=2, label="Revoked")
    owner = await device(app, "203.0.113.33", revoked_code)
    await owner.post("/api/calendars", json=CALENDAR)
    revoked.revoked_at = utcnow()
    await db.commit()
    refused = await join(client_from(app, "198.51.100.33"), revoked_code)
    assert (refused.status_code, refused.json()["error"]) == (400, "invite_invalid")


async def test_only_the_owner_sees_the_invite_code(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=1)
    owner = await device(app, "203.0.113.34", code)
    mine = await owner.get("/api/my/invite")
    assert mine.json() == {"code": code, "link": f"https://testserver/join#{code}"}
    qr = await owner.get("/api/my/invite/qr.svg")
    assert qr.headers["content-type"] == "image/svg+xml"
    assert qr.text.startswith("<svg")

    assert (await client_from(app, "198.51.100.34").get("/api/my/invite")).status_code == 401

    calendar = (await owner.post("/api/calendars", json=CALENDAR)).json()
    edit_url = (await owner.post(f"/api/calendars/{calendar['id']}/edit-link")).json()["edit_url"]
    helper = client_from(app, "192.0.2.34")
    exchanged = await helper.post(
        "/api/edit/exchange",
        json={
            "token": edit_url.split("#")[1],
            "pow": await pow_solution(helper, "edit"),
        },
    )
    assert exchanged.status_code == 200, exchanged.text
    no_invite = await helper.get("/api/my/invite")
    assert (no_invite.status_code, no_invite.json()["error"]) == (404, "no_invite")


async def test_sessions_in_use_are_renewed(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=1)
    with time_machine.travel(utcnow(), tick=False) as clock:
        owner = await device(app, "203.0.113.35", code)
        early = await owner.get("/api/session")
        assert "set-cookie" not in early.headers

        clock.shift(timedelta(days=45))
        later = await owner.get("/api/session")
        assert later.json()["active"] is True
        assert later.headers["set-cookie"].startswith(f"{COOKIE_NAME}=")
        session = (await db.scalars(select(CreatorSession))).one()
        await db.refresh(session)
        assert session.expires_at - utcnow() == timedelta(days=60)

        clock.shift(timedelta(days=50))
        assert (await owner.get("/api/session")).json()["active"] is True


async def test_a_revoked_invite_stops_opening_calendars_on_other_devices(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    invite, code = await create_invite(db, keys, uses=2)
    laptop = await device(app, "203.0.113.37", code)
    made_here = (await laptop.post("/api/calendars", json=CALENDAR)).json()
    phone = await device(app, "198.51.100.37", code)
    assert (await phone.get(f"/api/calendars/{made_here['id']}")).status_code == 200

    invite.revoked_at = utcnow()
    await db.commit()
    assert (await phone.get(f"/api/calendars/{made_here['id']}")).status_code == 404
    assert (await phone.get("/api/my/calendars")).json() == []
    assert (await laptop.get(f"/api/calendars/{made_here['id']}")).status_code == 200
    assert (await laptop.get("/api/my/invite")).status_code == 404
