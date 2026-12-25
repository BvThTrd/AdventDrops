import time_machine
from fastapi import FastAPI
from httpx import AsyncClient, Response
from pyotp.totp import TOTP
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.admin_sessions import COOKIE_NAME
from app.config import Keys
from app.models import AuthEvent, utcnow
from tests.conftest import ADMIN_PASSWORD, TOTP_SECRET
from tests.helpers import client_from, join


async def sign_in(
    http: AsyncClient, password: str = ADMIN_PASSWORD, code: str | None = None
) -> Response:
    return await http.post(
        "/api/admin/login", json={"password": password, "code": code or TOTP(TOTP_SECRET).now()}
    )


async def test_the_console_needs_a_signed_in_admin(app: FastAPI, client: AsyncClient) -> None:
    stranger = client_from(app, "203.0.113.50")
    assert (await stranger.get("/api/admin/session")).json() == {"active": False}
    refused = await stranger.get("/api/admin/invites")
    assert (refused.status_code, refused.json()["error"]) == (401, "admin_signed_out")
    assert (
        await stranger.post("/api/admin/invites", json={"label": "X", "uses": 1})
    ).status_code == 401


async def test_password_and_code_open_a_session_until_sign_out(
    app: FastAPI, client: AsyncClient
) -> None:
    admin = client_from(app, "203.0.113.51")
    with time_machine.travel(utcnow(), tick=False):
        signed = await sign_in(admin)
    assert signed.json() == {"active": True}
    cookie = signed.headers["set-cookie"]
    assert cookie.startswith(f"{COOKIE_NAME}=")
    for attribute in ("HttpOnly", "Path=/", "SameSite=strict", "Secure"):
        assert attribute in cookie
    assert (await admin.get("/api/admin/session")).json() == {"active": True}
    assert (await admin.post("/api/admin/logout")).status_code == 204
    assert (await admin.get("/api/admin/session")).json() == {"active": False}


async def test_wrong_password_or_code_is_refused_counted_and_locked(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    guesser = client_from(app, "203.0.113.52")
    wrong_password = await sign_in(guesser, password="hunter2")
    assert (wrong_password.status_code, wrong_password.json()["error"]) == (401, "admin_invalid")
    wrong_code = await sign_in(guesser, code="000000")
    assert wrong_code.json()["message"] == wrong_password.json()["message"]
    for _ in range(3):
        await sign_in(guesser, password="hunter2")
    locked = await sign_in(guesser)
    assert (locked.status_code, locked.json()["error"]) == (429, "locked")
    kinds = (await db.scalars(select(AuthEvent.kind))).all()
    assert kinds.count("admin_failed") == 5
    assert (await sign_in(guesser, code="12345")).status_code == 422


async def test_each_code_signs_in_once(app: FastAPI, client: AsyncClient) -> None:
    with time_machine.travel(utcnow(), tick=False):
        code = TOTP(TOTP_SECRET).now()
        assert (await sign_in(client_from(app, "203.0.113.53"), code=code)).status_code == 200
        replay = await sign_in(client_from(app, "198.51.100.53"), code=code)
        assert (replay.status_code, replay.json()["error"]) == (401, "admin_invalid")


async def test_the_admin_creates_reveals_and_revokes_invites(
    app: FastAPI, client: AsyncClient
) -> None:
    admin = client_from(app, "203.0.113.54")
    with time_machine.travel(utcnow(), tick=False):
        assert (await sign_in(admin)).status_code == 200

    created = await admin.post(
        "/api/admin/invites", json={"label": "Michelle", "uses": 3, "expires": "2099-12-31"}
    )
    assert created.status_code == 201, created.text
    body = created.json()
    code = body["code"]
    assert body["link"] == f"https://testserver/join#{code}"
    assert body["invite"]["status"] == "active"
    assert (body["invite"]["uses_left"], body["invite"]["calendars"]) == (3, 0)
    invite_id = body["invite"]["id"]

    listed = (await admin.get("/api/admin/invites")).json()
    assert [invite["label"] for invite in listed] == ["Michelle"]
    assert (await admin.get(f"/api/admin/invites/{invite_id}/code")).json()["code"] == code
    qr = await admin.get(f"/api/admin/invites/{invite_id}/qr.svg")
    assert qr.headers["content-type"] == "image/svg+xml"

    revoked = await admin.post(f"/api/admin/invites/{invite_id}/revoke")
    assert revoked.json()["status"] == "revoked"
    refused = await join(client_from(app, "198.51.100.54"), code)
    assert (refused.status_code, refused.json()["error"]) == (400, "invite_invalid")
    assert (await admin.post("/api/admin/invites/999/revoke")).status_code == 404


async def test_the_invite_form_is_validated_and_same_origin_only(
    app: FastAPI, client: AsyncClient
) -> None:
    admin = client_from(app, "203.0.113.55")
    with time_machine.travel(utcnow(), tick=False):
        assert (await sign_in(admin)).status_code == 200
    for bad in (
        {"label": "X", "uses": 0},
        {"label": "X", "uses": 1, "prefix": "N1"},
        {"label": "", "uses": 1},
    ):
        assert (await admin.post("/api/admin/invites", json=bad)).status_code == 422
    admin.headers["origin"] = "https://evil.example"
    assert (
        await admin.post("/api/admin/invites", json={"label": "X", "uses": 1})
    ).status_code == 403


async def test_the_admin_lists_and_disables_calendars(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    from datetime import date

    from app.models import Calendar, Report, Track

    stranger = client_from(app, "203.0.113.60")
    assert (await stranger.get("/api/admin/calendars")).status_code == 401
    assert (await stranger.post("/api/admin/calendars/1/disable")).status_code == 401

    calendar = Calendar(
        slug="Modr00000001",
        title="Noel",
        from_name="John",
        start_date=date(2026, 12, 1),
        day_count=5,
        status="published",
    )
    db.add(calendar)
    await db.flush()
    db.add(
        Track(
            calendar_id=calendar.id,
            day=1,
            source_url="https://www.deezer.com/track/1",
            source_platform="deezer",
            title="Song",
            artist="Artist",
        )
    )
    db.add(Report(calendar_id=calendar.id, reason="spam", ip_hash="x"))
    db.add(Report(calendar_id=calendar.id, reason="spam", ip_hash="y", status="closed"))
    await db.commit()

    admin = client_from(app, "203.0.113.61")
    with time_machine.travel(utcnow(), tick=False):
        assert (await sign_in(admin)).status_code == 200
    listed = (await admin.get("/api/admin/calendars")).json()
    assert [
        (row["slug"], row["status"], row["track_count"], row["open_reports"]) for row in listed
    ] == [("Modr00000001", "published", 1, 1)]
    assert listed[0]["share_url"] == "https://testserver/c/Modr00000001"
    assert listed[0]["start_date"] == "2026-12-01"

    friend = client_from(app, "198.51.100.61")
    assert (await friend.get("/api/c/Modr00000001")).status_code == 200

    disabled = await admin.post(f"/api/admin/calendars/{calendar.id}/disable")
    assert disabled.json()["status"] == "disabled"
    assert (await friend.get("/api/c/Modr00000001")).status_code == 404
    # Disabling twice changes nothing and keeps what the calendar was.
    assert (await admin.post(f"/api/admin/calendars/{calendar.id}/disable")).json()["status"] == (
        "disabled"
    )

    enabled = await admin.post(f"/api/admin/calendars/{calendar.id}/enable")
    assert enabled.json()["status"] == "published"
    assert (await friend.get("/api/c/Modr00000001")).status_code == 200

    kinds = (await db.scalars(select(AuthEvent.kind).order_by(AuthEvent.id))).all()
    assert [kind for kind in kinds if kind.startswith("calendar_")] == [
        "calendar_disabled",
        "calendar_enabled",
    ]
    assert (await admin.post("/api/admin/calendars/999/disable")).status_code == 404
    assert (await admin.post("/api/admin/calendars/999/enable")).status_code == 404


async def test_enabling_a_disabled_draft_gives_a_draft_back(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    from datetime import date

    from app.models import Calendar

    calendar = Calendar(
        slug="Modr00000002",
        title="Draft",
        from_name="Jo",
        start_date=date(2026, 12, 1),
        day_count=3,
        status="draft",
    )
    db.add(calendar)
    await db.commit()
    admin = client_from(app, "203.0.113.62")
    with time_machine.travel(utcnow(), tick=False):
        assert (await sign_in(admin)).status_code == 200
    await admin.post(f"/api/admin/calendars/{calendar.id}/disable")
    back = await admin.post(f"/api/admin/calendars/{calendar.id}/enable")
    assert back.json()["status"] == "draft"
    # A calendar disabled before this memory existed comes back as a draft.
    await admin.post(f"/api/admin/calendars/{calendar.id}/disable")
    await db.refresh(calendar)
    calendar.status_before_disable = None
    await db.commit()
    assert (await admin.post(f"/api/admin/calendars/{calendar.id}/enable")).json()["status"] == (
        "draft"
    )


async def test_the_admin_reads_and_closes_reports(
    app: FastAPI, client: AsyncClient, db: AsyncSession
) -> None:
    from datetime import date

    from app.models import Calendar, Report

    calendar = Calendar(
        slug="Rept00000001",
        title="Noel",
        from_name="John",
        start_date=date(2026, 12, 1),
        day_count=3,
        status="published",
    )
    other = Calendar(
        slug="Rept00000002",
        title="Other",
        from_name="Jo",
        start_date=date(2026, 12, 1),
        day_count=3,
        status="published",
    )
    db.add_all([calendar, other])
    await db.flush()
    db.add_all(
        [
            Report(calendar_id=calendar.id, reason="spam", details="Ads", ip_hash="a"),
            Report(calendar_id=calendar.id, reason="abuse", details="", ip_hash="b"),
            Report(
                calendar_id=calendar.id, reason="other", details="old", ip_hash="c", status="closed"
            ),
            Report(calendar_id=other.id, reason="spam", details="elsewhere", ip_hash="d"),
        ]
    )
    await db.commit()

    stranger = client_from(app, "203.0.113.70")
    assert (await stranger.get(f"/api/admin/calendars/{calendar.id}/reports")).status_code == 401
    assert (await stranger.post("/api/admin/reports/1/close")).status_code == 401
    assert (
        await stranger.post(f"/api/admin/calendars/{calendar.id}/reports/close")
    ).status_code == 401

    admin = client_from(app, "203.0.113.71")
    with time_machine.travel(utcnow(), tick=False):
        assert (await sign_in(admin)).status_code == 200

    listed = (await admin.get(f"/api/admin/calendars/{calendar.id}/reports")).json()
    assert [(row["reason"], row["details"]) for row in listed] == [("abuse", ""), ("spam", "Ads")]
    assert set(listed[0]) == {"id", "reason", "details", "created_at"}

    closed = await admin.post(f"/api/admin/reports/{listed[0]['id']}/close")
    assert closed.json()["open_reports"] == 1
    again = await admin.post(f"/api/admin/reports/{listed[0]['id']}/close")
    assert again.json()["open_reports"] == 1
    assert [
        row["reason"]
        for row in (await admin.get(f"/api/admin/calendars/{calendar.id}/reports")).json()
    ] == ["spam"]

    everything = await admin.post(f"/api/admin/calendars/{calendar.id}/reports/close")
    assert everything.json()["open_reports"] == 0
    assert (await admin.get(f"/api/admin/calendars/{calendar.id}/reports")).json() == []
    elsewhere = (await admin.get("/api/admin/calendars")).json()
    assert {row["slug"]: row["open_reports"] for row in elsewhere} == {
        "Rept00000001": 0,
        "Rept00000002": 1,
    }

    kinds = (await db.scalars(select(AuthEvent.kind).order_by(AuthEvent.id))).all()
    assert [kind for kind in kinds if "report" in kind] == ["report_closed", "reports_closed"]
    assert (await admin.get("/api/admin/calendars/999/reports")).status_code == 404
    assert (await admin.post("/api/admin/reports/999/close")).status_code == 404
    assert (await admin.post("/api/admin/calendars/999/reports/close")).status_code == 404


async def test_the_overview_counts_what_the_site_holds_now(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    from datetime import date

    from app.models import Calendar, OpenCount, Rating, Report, Track
    from tests.helpers import create_invite

    stranger = client_from(app, "203.0.113.80")
    assert (await stranger.get("/api/admin/overview")).status_code == 401

    admin = client_from(app, "203.0.113.81")
    with time_machine.travel(utcnow(), tick=False):
        assert (await sign_in(admin)).status_code == 200
    empty = (await admin.get("/api/admin/overview")).json()
    assert all(value == 0 for value in empty.values())

    for slug, status in (("Over00000001", "published"), ("Over00000002", "published")):
        db.add(
            Calendar(
                slug=slug,
                title=slug,
                from_name="J",
                start_date=date(2026, 12, 1),
                day_count=3,
                status=status,
            )
        )
    db.add(
        Calendar(
            slug="Over00000003",
            title="d",
            from_name="J",
            start_date=date(2026, 12, 1),
            day_count=3,
            status="draft",
        )
    )
    db.add(
        Calendar(
            slug="Over00000004",
            title="x",
            from_name="J",
            start_date=date(2026, 12, 1),
            day_count=3,
            status="disabled",
        )
    )
    await db.flush()
    first = (await db.scalars(select(Calendar).where(Calendar.slug == "Over00000001"))).one()
    tracks = [
        Track(
            calendar_id=first.id,
            day=day,
            source_url=f"https://www.deezer.com/track/{day}",
            source_platform="deezer",
            title="S",
            artist="A",
        )
        for day in (1, 2)
    ]
    db.add_all(tracks)
    await db.flush()
    db.add_all(
        [OpenCount(track_id=tracks[0].id, opens=3), OpenCount(track_id=tracks[1].id, opens=4)]
    )
    db.add_all(
        [
            Rating(track_id=tracks[0].id, listener_hash="a", score=5),
            Rating(track_id=tracks[0].id, listener_hash="b", score=3),
        ]
    )
    db.add_all(
        [
            Report(calendar_id=first.id, reason="spam", ip_hash="x"),
            Report(calendar_id=first.id, reason="spam", ip_hash="y", status="closed"),
        ]
    )
    low, _ = await create_invite(db, keys, uses=1, label="Low")
    await create_invite(db, keys, uses=5, label="Plenty")
    revoked, _ = await create_invite(db, keys, uses=1, label="Revoked")
    revoked.revoked_at = utcnow()
    await db.commit()
    assert low.uses_left == 1

    counted = (await admin.get("/api/admin/overview")).json()
    assert counted == {
        "calendars_published": 2,
        "calendars_draft": 1,
        "calendars_disabled": 1,
        "songs": 2,
        "opens": 7,
        "ratings": 2,
        "open_reports": 1,
        "invites_active": 2,
        "invites_low": 1,
    }
