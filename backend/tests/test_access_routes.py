import ipaddress
import logging
from datetime import date, timedelta
from pathlib import Path

import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import edit_links, guard
from app.auth import origin as origin_check
from app.auth.creator_sessions import COOKIE_NAME
from app.config import Keys
from app.invites import codes
from app.main import create_app
from app.models import AuthEvent, Calendar, CalendarAccess, utcnow
from tests.conftest import create_schema, make_settings
from tests.helpers import client_from, create_invite, join, pow_solution


def without_request_id(body: dict) -> dict:
    return {key: value for key, value in body.items() if key != "request_id"}


async def test_join_with_a_valid_code_opens_a_session(
    client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=3)
    response = await join(client, code.lower().replace("-", " "))
    assert response.status_code == 200
    joined = {"active": True, "can_create": True, "uses_left": 3, "has_invite": True}
    assert response.json() == joined
    cookie = response.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE_NAME}=")
    for attribute in ("Secure", "HttpOnly", "SameSite=lax", "Path=/"):
        assert attribute.lower() in cookie.lower()
    assert "domain" not in cookie.lower()
    session = await client.get("/api/session")
    assert session.json() == joined


async def test_bad_codes_all_get_the_same_answer(
    client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    expired, expired_code = await create_invite(db, keys)
    expired.expires_at = utcnow() - timedelta(minutes=1)
    revoked, revoked_code = await create_invite(db, keys)
    revoked.revoked_at = utcnow()
    used_up, used_up_code = await create_invite(db, keys, uses=1)
    used_up.uses_left = 0
    await db.commit()
    unknown_code = codes.generate("NOEL").display

    bodies = []
    for code in (unknown_code, expired_code, revoked_code, used_up_code):
        response = await join(client, code)
        assert response.status_code == 400
        bodies.append(without_request_id(response.json()))
    assert all(body == bodies[0] for body in bodies)
    assert bodies[0] == {"error": "invite_invalid", "message": "This code does not work."}

    details = (await db.scalars(select(AuthEvent.detail).order_by(AuthEvent.id))).all()
    assert details == ["unknown", "expired", "revoked", "used_up"]


async def test_join_needs_a_fresh_proof_of_work(
    client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys)
    solution = await pow_solution(client)
    first = await client.post("/api/join", json={"code": code, "pow": solution})
    assert first.status_code == 200
    replay = await client.post("/api/join", json={"code": code, "pow": solution})
    assert replay.status_code == 400
    assert replay.json()["error"] == "pow_invalid"
    edit_solution = await pow_solution(client, purpose="edit")
    wrong_purpose = await client.post("/api/join", json={"code": code, "pow": edit_solution})
    assert wrong_purpose.json()["error"] == "pow_invalid"
    missing = await client.post("/api/join", json={"code": code})
    assert missing.status_code == 422
    assert code not in missing.text


async def test_five_failures_lock_the_ip_and_raise_difficulty(
    app: FastAPI, client: AsyncClient
) -> None:
    attacker = client_from(app, "198.51.100.50")
    difficulties = []
    for _ in range(5):
        challenge = await attacker.get("/api/pow/challenge", params={"purpose": "join"})
        difficulties.append(challenge.json()["maxnumber"])
        response = await join(attacker, codes.generate("NOEL").display)
        assert response.status_code == 400
    assert difficulties == [200, 400, 800, 1600, 3200]

    locked = await attacker.get("/api/pow/challenge", params={"purpose": "join"})
    assert locked.status_code == 429
    assert locked.json()["retry_after"] == int(locked.headers["retry-after"]) > 0

    neighbour = client_from(app, "198.51.101.1")
    assert (
        await neighbour.get("/api/pow/challenge", params={"purpose": "join"})
    ).status_code == 200


async def test_spoofed_forwarded_for_does_not_dodge_the_lockout(
    app: FastAPI, client: AsyncClient
) -> None:
    for index in range(5):
        spoofer = client_from(app, "198.51.100.60", **{"x-forwarded-for": f"10.9.9.{index}"})
        await join(spoofer, codes.generate("NOEL").display)
    spoofer = client_from(app, "198.51.100.60", **{"x-forwarded-for": "10.9.9.99"})
    response = await spoofer.get("/api/pow/challenge", params={"purpose": "join"})
    assert response.status_code == 429


async def test_trusted_proxy_separates_clients_behind_it(tmp_path: Path) -> None:
    settings = make_settings(tmp_path, trusted_proxy_ips="172.18.0.1")
    assert settings.trusted_proxy_ips == (ipaddress.ip_network("172.18.0.1/32"),)
    create_schema(settings)
    app = create_app(settings)
    async with LifespanManager(app):
        for _ in range(5):
            behind = client_from(app, "172.18.0.1", **{"x-forwarded-for": "198.51.100.70"})
            await join(behind, codes.generate("NOEL").display)
        blocked = client_from(app, "172.18.0.1", **{"x-forwarded-for": "198.51.100.70"})
        other = client_from(app, "172.18.0.1", **{"x-forwarded-for": "203.0.113.70"})
        assert (await blocked.get("/api/pow/challenge?purpose=join")).status_code == 429
        assert (await other.get("/api/pow/challenge?purpose=join")).status_code == 200


async def test_breaker_slows_every_attempt(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys, monkeypatch: pytest.MonkeyPatch
) -> None:
    delays: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        delays.append(seconds)

    monkeypatch.setattr(guard.asyncio, "sleep", fake_sleep)
    monkeypatch.setattr(
        guard.limiter, "GLOBAL_RULE", guard.limiter.Rule(window=3600, threshold=3, lockable=False)
    )
    for index in range(3):
        await join(client_from(app, f"192.0.{index}.9"), codes.generate("NOEL").display)
    assert delays == []
    _, code = await create_invite(db, keys)
    response = await join(client_from(app, "203.0.113.80"), code)
    assert response.status_code == 200
    assert delays == [guard.BREAKER_DELAY_SECONDS]


async def test_cross_site_posts_are_refused(
    client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys)
    solution = await pow_solution(client)
    for origin in ("https://evil.example", None):
        headers = {"origin": origin} if origin else {}
        client.headers.pop("origin", None)
        response = await client.post(
            "/api/join", json={"code": code, "pow": solution}, headers=headers
        )
        assert response.status_code == 403


async def test_same_site_at_another_address_names_the_setting(
    client: AsyncClient, db: AsyncSession, keys: Keys, caplog: pytest.LogCaptureFixture
) -> None:
    _, code = await create_invite(db, keys)
    solution = await pow_solution(client)
    origin_check.reported.clear()
    caplog.set_level(logging.WARNING, logger="app.security")
    for origin in ("http://testserver", "https://testserver:8443"):
        response = await client.post(
            "/api/join", json={"code": code, "pow": solution}, headers={"origin": origin}
        )
        assert response.status_code == 403
        assert response.json()["error"] == "wrong_base_url"
        assert response.json()["expected"] == "https://testserver"
    assert "PUBLIC_BASE_URL is https://testserver but the site is used at http://testserver" in (
        caplog.text
    )
    cross_site = await client.post(
        "/api/join",
        json={"code": code, "pow": solution},
        headers={"origin": "https://evil.example"},
    )
    assert cross_site.json() == {
        "error": "bad_origin",
        "message": "Cross-site request refused.",
        "request_id": cross_site.json()["request_id"],
    }


async def test_invite_code_never_reaches_the_logs(
    client: AsyncClient, db: AsyncSession, keys: Keys, caplog: pytest.LogCaptureFixture
) -> None:
    _, code = await create_invite(db, keys)
    caplog.set_level(logging.DEBUG)
    await join(client, code)
    await join(client, code[:-1] + ("0" if code[-1] != "0" else "1"))
    body = code.replace("-", "")[-17:-1]
    assert all(body not in record.getMessage() for record in caplog.records)


async def test_logout_forgets_the_browser(
    client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys)
    await join(client, code)
    assert (await client.post("/api/session/logout")).status_code == 204
    assert (await client.get("/api/session")).json() == {
        "active": False,
        "can_create": False,
        "uses_left": 0,
        "has_invite": False,
    }


async def make_calendar(db: AsyncSession, status: str = "published") -> tuple[Calendar, str]:
    token, token_hash = edit_links.new_edit_token()
    calendar = Calendar(
        slug="EditLink0001" if status == "published" else "EditLink0002",
        title="Test",
        from_name="Me",
        start_date=date(2026, 12, 1),
        day_count=24,
        status=status,
        edit_token_hash=token_hash,
    )
    db.add(calendar)
    await db.commit()
    return calendar, token


async def exchange(client: AsyncClient, token: str) -> dict:
    solution = await pow_solution(client, purpose="edit")
    response = await client.post("/api/edit/exchange", json={"token": token, "pow": solution})
    return {"status": response.status_code, **without_request_id(response.json())}


async def test_edit_link_exchange_grants_access(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar, token = await make_calendar(db)
    assert await exchange(client, token) == {"status": 200, "calendar_id": calendar.id}
    session = await client.get("/api/session")
    assert session.json()["active"] is True
    assert session.json()["can_create"] is False
    assert session.json()["has_invite"] is False
    grants = (await db.scalars(select(CalendarAccess))).all()
    assert [grant.calendar_id for grant in grants] == [calendar.id]


async def test_bad_edit_links_get_the_same_answer(client: AsyncClient, db: AsyncSession) -> None:
    _, disabled_token = await make_calendar(db, status="disabled")
    expected = {"status": 400, "error": "link_invalid", "message": "This link does not work."}
    assert await exchange(client, disabled_token) == expected
    assert await exchange(client, "x" * 43) == expected
    assert await exchange(client, "short") == expected


async def test_rotating_an_edit_link_kills_the_old_one(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    calendar, old_token = await make_calendar(db)
    assert (await exchange(client, old_token))["status"] == 200
    new_token = await edit_links.rotate(db, calendar)
    await db.commit()
    assert (await db.scalars(select(CalendarAccess))).all() == []
    fresh = client_from(app, "203.0.113.90")
    assert (await exchange(fresh, old_token))["status"] == 400
    assert (await exchange(fresh, new_token))["status"] == 200
