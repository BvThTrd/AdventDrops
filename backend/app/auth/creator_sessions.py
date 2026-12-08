import hashlib
import secrets
from datetime import timedelta

from fastapi import Request, Response
from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.audit import user_agent
from app.auth.client_ip import client_ip
from app.deps import Db
from app.errors import AppError
from app.models import Calendar, CalendarAccess, CreatorSession, InviteCode, utcnow

COOKIE_NAME = "__Host-ad_session"
SESSION_LIFETIME = timedelta(days=60)
RENEW_WITHIN = timedelta(days=30)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


async def load_session(db: AsyncSession, request: Request) -> CreatorSession | None:
    token = request.cookies.get(COOKIE_NAME)
    if not token or len(token) > 64:
        return None
    session = await db.scalar(
        select(CreatorSession).where(CreatorSession.id_hash == hash_token(token))
    )
    if session is None or session.expires_at <= utcnow():
        return None
    return session


async def create_session(
    db: AsyncSession, request: Request, invite_id: int | None
) -> tuple[CreatorSession, str]:
    token = secrets.token_urlsafe(32)
    now = utcnow()
    session = CreatorSession(
        id_hash=hash_token(token),
        invite_id=invite_id,
        created_at=now,
        last_seen_at=now,
        expires_at=now + SESSION_LIFETIME,
        ip=client_ip(request),
        user_agent=user_agent(request),
    )
    db.add(session)
    await db.flush()
    return session, token


def renew(request: Request, response: Response, session: CreatorSession) -> None:
    """A session in use never runs out: once it is past its first month it gets 60 more days."""
    now = utcnow()
    token = request.cookies.get(COOKIE_NAME)
    if token and session.expires_at - now < RENEW_WITHIN:
        session.expires_at = now + SESSION_LIFETIME
        session.last_seen_at = now
        set_session_cookie(response, token)


def set_session_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(SESSION_LIFETIME.total_seconds()),
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )


def clear_session_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="lax")


async def require_creator(request: Request, db: Db) -> CreatorSession:
    session = await load_session(db, request)
    if session is None:
        raise AppError(401, "no_session", "Use your invite or edit link again.")
    return session


async def grant_access(db: AsyncSession, session_id: int, calendar_id: int) -> None:
    await db.execute(
        insert(CalendarAccess)
        .values(session_id=session_id, calendar_id=calendar_id, created_at=utcnow())
        .on_conflict_do_nothing()
    )


async def live_invite(db: AsyncSession, session: CreatorSession) -> InviteCode | None:
    """The session's invite unless the admin revoked it: a revoked code opens nothing any more."""
    invite = await db.get(InviteCode, session.invite_id) if session.invite_id else None
    return invite if invite is not None and invite.revoked_at is None else None


async def can_manage(db: AsyncSession, session: CreatorSession, calendar: Calendar) -> bool:
    """An invite belongs to one person: every device signed in with it manages its calendars."""
    same_owner = calendar.invite_id is not None and calendar.invite_id == session.invite_id
    if same_owner and await live_invite(db, session) is not None:
        return True
    return await has_access(db, session.id, calendar.id)


async def has_access(db: AsyncSession, session_id: int, calendar_id: int) -> bool:
    found = await db.scalar(
        select(CalendarAccess.calendar_id).where(
            CalendarAccess.session_id == session_id, CalendarAccess.calendar_id == calendar_id
        )
    )
    return found is not None
