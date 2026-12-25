import asyncio
import io
from collections.abc import Sequence
from datetime import UTC, datetime, time
from typing import Annotated, Any, cast

import segno
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import CursorResult, delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import admin_sessions, audit, guard, limiter
from app.auth.client_ip import client_ip
from app.auth.origin import require_same_origin
from app.config import Settings
from app.core.views import share_url
from app.deps import Db, KeysDep, SettingsDep
from app.errors import AppError
from app.invites import service
from app.models import (
    AdminSession,
    Calendar,
    InviteCode,
    OpenCount,
    Rating,
    Report,
    Track,
    utcnow,
)
from app.schemas import (
    AdminCalendarOut,
    AdminInviteCreatedOut,
    AdminInviteIn,
    AdminInviteOut,
    AdminLoginIn,
    AdminOverviewOut,
    AdminReportOut,
    AdminSessionOut,
    CalendarStatus,
    InviteCodeOut,
)

router = APIRouter(prefix="/api/admin", dependencies=[Depends(require_same_origin)])
Admin = Annotated[AdminSession, Depends(admin_sessions.require_admin)]


@router.get("/session")
async def admin_session(request: Request, db: Db) -> AdminSessionOut:
    return AdminSessionOut(active=await admin_sessions.load(db, request) is not None)


@router.post("/login")
async def login(
    body: AdminLoginIn, request: Request, response: Response, db: Db, settings: SettingsDep
) -> AdminSessionOut:
    """Password, then an authenticator code; failures feed the same lockouts as invite codes."""
    ip = client_ip(request)
    status = await limiter.get_status(db, ip)
    if status.locked:
        raise guard.locked_error(status)
    if status.breaker:
        await asyncio.sleep(guard.BREAKER_DELAY_SECONDS)
    password_good = admin_sessions.password_ok(settings, body.password)
    if not password_good or not await admin_sessions.code_ok(db, settings, body.code, utcnow()):
        await guard.fail_attempt(
            db, request, ip, "admin_failed", "password" if not password_good else "code"
        )
        raise AppError(401, "admin_invalid", "Wrong password or code.")
    token = await admin_sessions.create(db, request)
    admin_sessions.set_cookie(response, token)
    audit.record(db, request, "admin_ok")
    await db.commit()
    return AdminSessionOut(active=True)


@router.post("/logout", status_code=204)
async def logout(request: Request, response: Response, db: Db) -> None:
    session = await admin_sessions.load(db, request)
    if session is not None:
        await db.execute(delete(AdminSession).where(AdminSession.id == session.id))
        await db.commit()
    admin_sessions.clear_cookie(response)


async def calendar_counts(db: AsyncSession) -> dict[int, int]:
    rows = await db.execute(
        select(Calendar.invite_id, func.count())
        .where(Calendar.invite_id.is_not(None))
        .group_by(Calendar.invite_id)
    )
    return {invite_id: count for invite_id, count in rows if invite_id is not None}


def invite_out(invite: InviteCode, calendars: int) -> AdminInviteOut:
    return AdminInviteOut(
        id=invite.id,
        label=invite.label,
        prefix=invite.prefix,
        max_uses=invite.max_uses,
        uses_left=invite.uses_left,
        status=service.status_of(invite, utcnow()),
        expires_at=invite.expires_at,
        created_at=invite.created_at,
        last_used_at=invite.last_used_at,
        calendars=calendars,
    )


async def invite_or_404(db: AsyncSession, invite_id: int) -> InviteCode:
    invite = await db.get(InviteCode, invite_id)
    if invite is None:
        raise AppError(404, "not_found", "Invite not found.")
    return invite


@router.get("/invites")
async def list_invites(db: Db, admin: Admin) -> list[AdminInviteOut]:
    invites: Sequence[InviteCode] = (
        await db.scalars(select(InviteCode).order_by(InviteCode.id.desc()))
    ).all()
    counts = await calendar_counts(db)
    return [invite_out(invite, counts.get(invite.id, 0)) for invite in invites]


@router.post("/invites", status_code=201)
async def create_invite(
    body: AdminInviteIn,
    request: Request,
    db: Db,
    keys: KeysDep,
    settings: SettingsDep,
    admin: Admin,
) -> AdminInviteCreatedOut:
    expires_at = datetime.combine(body.expires, time(23, 59, 59), UTC) if body.expires else None
    invite, code = await service.create_invite(
        db, keys, body.label, body.uses, body.prefix, expires_at
    )
    audit.record(db, request, "invite_created", f"invite={invite.id}")
    await db.commit()
    return AdminInviteCreatedOut(
        invite=invite_out(invite, 0), code=code, link=service.invite_link(settings, code)
    )


@router.post("/invites/{invite_id}/revoke")
async def revoke_invite(invite_id: int, request: Request, db: Db, admin: Admin) -> AdminInviteOut:
    invite = await invite_or_404(db, invite_id)
    if invite.revoked_at is None:
        invite.revoked_at = utcnow()
        audit.record(db, request, "invite_revoked", f"invite={invite.id}")
        await db.commit()
    return invite_out(invite, (await calendar_counts(db)).get(invite.id, 0))


@router.get("/invites/{invite_id}/code")
async def invite_code(
    invite_id: int, db: Db, keys: KeysDep, settings: SettingsDep, admin: Admin
) -> InviteCodeOut:
    code = service.reveal_code(keys, await invite_or_404(db, invite_id))
    return InviteCodeOut(code=code, link=service.invite_link(settings, code))


@router.get("/invites/{invite_id}/qr.svg")
async def invite_qr(
    invite_id: int, db: Db, keys: KeysDep, settings: SettingsDep, admin: Admin
) -> Response:
    code = service.reveal_code(keys, await invite_or_404(db, invite_id))
    buffer = io.BytesIO()
    segno.make(service.invite_link(settings, code), error="m").save(
        buffer, kind="svg", scale=8, border=2, dark="#000000", light="#FFFFFF", xmldecl=False
    )
    return Response(buffer.getvalue(), media_type="image/svg+xml")


async def calendar_out_for_admin(
    db: AsyncSession, settings: Settings, calendars: Sequence[Calendar]
) -> list[AdminCalendarOut]:
    ids = [calendar.id for calendar in calendars]
    track_counts = dict(
        (
            await db.execute(
                select(Track.calendar_id, func.count())
                .where(Track.calendar_id.in_(ids))
                .group_by(Track.calendar_id)
            )
        ).all()
    )
    report_counts = dict(
        (
            await db.execute(
                select(Report.calendar_id, func.count())
                .where(Report.calendar_id.in_(ids), Report.status == "open")
                .group_by(Report.calendar_id)
            )
        ).all()
    )
    labels = dict((await db.execute(select(InviteCode.id, InviteCode.label))).all())
    return [
        AdminCalendarOut(
            id=calendar.id,
            slug=calendar.slug,
            title=calendar.title,
            from_name=calendar.from_name,
            invite_id=calendar.invite_id,
            invite_label=labels.get(calendar.invite_id) if calendar.invite_id else None,
            status=cast(CalendarStatus, calendar.status),
            start_date=calendar.start_date,
            day_count=calendar.day_count,
            track_count=track_counts.get(calendar.id, 0),
            open_reports=report_counts.get(calendar.id, 0),
            share_url=share_url(settings, calendar),
            created_at=calendar.created_at,
            published_at=calendar.published_at,
        )
        for calendar in calendars
    ]


async def calendar_or_404(db: AsyncSession, calendar_id: int) -> Calendar:
    calendar = await db.get(Calendar, calendar_id)
    if calendar is None:
        raise AppError(404, "not_found", "Calendar not found.")
    return calendar


@router.get("/calendars")
async def list_calendars(db: Db, settings: SettingsDep, admin: Admin) -> list[AdminCalendarOut]:
    calendars = (await db.scalars(select(Calendar).order_by(Calendar.id.desc()))).all()
    return await calendar_out_for_admin(db, settings, calendars)


@router.post("/calendars/{calendar_id}/disable")
async def disable_calendar(
    calendar_id: int, request: Request, db: Db, settings: SettingsDep, admin: Admin
) -> AdminCalendarOut:
    """Friends see it as not found and its edit links stop working; nothing is deleted."""
    calendar = await calendar_or_404(db, calendar_id)
    if calendar.status != "disabled":
        calendar.status_before_disable = calendar.status
        calendar.status = "disabled"
        audit.record(db, request, "calendar_disabled", f"calendar={calendar.id}")
        await db.commit()
    return (await calendar_out_for_admin(db, settings, [calendar]))[0]


@router.post("/calendars/{calendar_id}/enable")
async def enable_calendar(
    calendar_id: int, request: Request, db: Db, settings: SettingsDep, admin: Admin
) -> AdminCalendarOut:
    """Puts the calendar back as it was before it was disabled (a draft when that is unknown)."""
    calendar = await calendar_or_404(db, calendar_id)
    if calendar.status == "disabled":
        calendar.status = calendar.status_before_disable or "draft"
        calendar.status_before_disable = None
        audit.record(db, request, "calendar_enabled", f"calendar={calendar.id}")
        await db.commit()
    return (await calendar_out_for_admin(db, settings, [calendar]))[0]


@router.get("/calendars/{calendar_id}/reports")
async def list_reports(calendar_id: int, db: Db, admin: Admin) -> list[AdminReportOut]:
    """The reports still waiting for the admin, newest first. Who sent one is never stored."""
    await calendar_or_404(db, calendar_id)
    reports = (
        await db.scalars(
            select(Report)
            .where(Report.calendar_id == calendar_id, Report.status == "open")
            .order_by(Report.id.desc())
        )
    ).all()
    return [
        AdminReportOut(
            id=report.id, reason=report.reason, details=report.details, created_at=report.created_at
        )
        for report in reports
    ]


@router.post("/reports/{report_id}/close")
async def close_report(
    report_id: int, request: Request, db: Db, settings: SettingsDep, admin: Admin
) -> AdminCalendarOut:
    report = await db.get(Report, report_id)
    if report is None:
        raise AppError(404, "not_found", "Report not found.")
    calendar = await calendar_or_404(db, report.calendar_id)
    if report.status == "open":
        report.status = "closed"
        audit.record(db, request, "report_closed", f"report={report.id} calendar={calendar.id}")
        await db.commit()
    return (await calendar_out_for_admin(db, settings, [calendar]))[0]


@router.post("/calendars/{calendar_id}/reports/close")
async def close_reports(
    calendar_id: int, request: Request, db: Db, settings: SettingsDep, admin: Admin
) -> AdminCalendarOut:
    calendar = await calendar_or_404(db, calendar_id)
    result = cast(
        CursorResult[Any],
        await db.execute(
            update(Report)
            .where(Report.calendar_id == calendar.id, Report.status == "open")
            .values(status="closed")
        ),
    )
    if result.rowcount:
        audit.record(
            db, request, "reports_closed", f"calendar={calendar.id} count={result.rowcount}"
        )
    await db.commit()
    return (await calendar_out_for_admin(db, settings, [calendar]))[0]


# An active invite with this many calendars left or fewer is about to run out.
LOW_USES = 1


@router.get("/overview")
async def overview(db: Db, admin: Admin) -> AdminOverviewOut:
    by_status = dict(
        (await db.execute(select(Calendar.status, func.count()).group_by(Calendar.status))).all()
    )
    now = utcnow()
    active = [
        invite
        for invite in (await db.scalars(select(InviteCode))).all()
        if service.status_of(invite, now) == "active"
    ]
    return AdminOverviewOut(
        calendars_published=by_status.get("published", 0),
        calendars_draft=by_status.get("draft", 0),
        calendars_disabled=by_status.get("disabled", 0),
        songs=await db.scalar(select(func.count()).select_from(Track)) or 0,
        opens=await db.scalar(select(func.coalesce(func.sum(OpenCount.opens), 0))) or 0,
        ratings=await db.scalar(select(func.count()).select_from(Rating)) or 0,
        open_reports=await db.scalar(
            select(func.count()).select_from(Report).where(Report.status == "open")
        )
        or 0,
        invites_active=len(active),
        invites_low=sum(1 for invite in active if invite.uses_left <= LOW_USES),
    )
