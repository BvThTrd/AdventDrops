import asyncio
import io
from collections.abc import Sequence
from datetime import UTC, datetime, time
from typing import Annotated

import segno
from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import admin_sessions, audit, guard, limiter
from app.auth.client_ip import client_ip
from app.auth.origin import require_same_origin
from app.deps import Db, KeysDep, SettingsDep
from app.errors import AppError
from app.invites import service
from app.models import AdminSession, Calendar, InviteCode, utcnow
from app.schemas import (
    AdminInviteCreatedOut,
    AdminInviteIn,
    AdminInviteOut,
    AdminLoginIn,
    AdminSessionOut,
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
