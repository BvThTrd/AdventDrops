from typing import Literal

from fastapi import APIRouter, Depends, Request, Response
from sqlalchemy import delete

from app.auth import audit, creator_sessions, edit_links, guard
from app.auth.origin import require_same_origin
from app.deps import Db, KeysDep
from app.errors import AppError
from app.invites import service
from app.models import CreatorSession, InviteCode, utcnow
from app.schemas import (
    EditExchangeIn,
    EditExchangeOut,
    JoinIn,
    PowChallengeOut,
    SessionOut,
)

router = APIRouter(prefix="/api", dependencies=[Depends(require_same_origin)])


@router.get("/pow/challenge")
async def pow_challenge(
    purpose: Literal["join", "edit"], request: Request, db: Db, keys: KeysDep
) -> PowChallengeOut:
    return PowChallengeOut(**await guard.challenge_for(db, request, keys, purpose))


@router.post("/join")
async def join(
    body: JoinIn, request: Request, response: Response, db: Db, keys: KeysDep
) -> SessionOut:
    ip = await guard.check_attempt(db, request, keys, body.pow, "join")
    invite, reason = await service.find_invite_for_join(db, keys, body.code)
    if invite is None:
        await guard.fail_attempt(db, request, ip, "invite_failed", reason)
        raise AppError(400, "invite_invalid", "This code does not work.")
    session = await creator_sessions.load_session(db, request)
    detail = f"invite={invite.id} {reason}"
    if session is None:
        session, token = await creator_sessions.create_session(db, request, invite.id)
        creator_sessions.set_session_cookie(response, token)
    elif session.invite_id != invite.id:
        current = await db.get(InviteCode, session.invite_id) if session.invite_id else None
        # A browser holds one invite: opening someone else's link must not swap it silently.
        if current is not None and current.revoked_at is None:
            if not body.switch:
                raise AppError(
                    409,
                    "invite_switch",
                    "This browser already uses another invite.",
                    extra={"current": current.label, "invite": invite.label},
                )
            detail += f" switched from invite={current.id}"
        session.invite_id = invite.id
    audit.record(db, request, "invite_ok", detail)
    await db.commit()
    if reason == "manage_only":
        return SessionOut(active=True, has_invite=True)
    return SessionOut(active=True, can_create=True, uses_left=invite.uses_left, has_invite=True)


@router.get("/session")
async def session_info(request: Request, response: Response, db: Db) -> SessionOut:
    session = await creator_sessions.load_session(db, request)
    if session is None:
        return SessionOut(active=False)
    creator_sessions.renew(request, response, session)
    await db.commit()
    invite = await db.get(InviteCode, session.invite_id) if session.invite_id else None
    if invite is None or invite.revoked_at is not None:
        return SessionOut(active=True)
    if service.status_of(invite, utcnow()) != "active":
        return SessionOut(active=True, has_invite=True)
    return SessionOut(active=True, can_create=True, uses_left=invite.uses_left, has_invite=True)


@router.post("/session/logout", status_code=204)
async def logout(request: Request, response: Response, db: Db) -> None:
    session = await creator_sessions.load_session(db, request)
    if session is not None:
        await db.execute(delete(CreatorSession).where(CreatorSession.id == session.id))
        await db.commit()
    creator_sessions.clear_session_cookie(response)


@router.post("/edit/exchange")
async def exchange_edit_link(
    body: EditExchangeIn, request: Request, response: Response, db: Db, keys: KeysDep
) -> EditExchangeOut:
    ip = await guard.check_attempt(db, request, keys, body.pow, "edit")
    calendar = await edit_links.find_calendar(db, body.token)
    if calendar is None:
        await guard.fail_attempt(db, request, ip, "edit_failed", "unknown or disabled")
        raise AppError(400, "link_invalid", "This link does not work.")
    session = await creator_sessions.load_session(db, request)
    if session is None:
        session, token = await creator_sessions.create_session(db, request, invite_id=None)
        creator_sessions.set_session_cookie(response, token)
    await creator_sessions.grant_access(db, session.id, calendar.id)
    audit.record(db, request, "edit_ok", f"calendar={calendar.id}")
    await db.commit()
    return EditExchangeOut(calendar_id=calendar.id)
