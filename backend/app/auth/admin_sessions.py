import hmac
import secrets
from datetime import datetime, timedelta

from argon2 import PasswordHasher
from argon2.exceptions import InvalidHashError, VerificationError
from fastapi import Request, Response
from pyotp.totp import TOTP
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.audit import user_agent
from app.auth.client_ip import client_ip
from app.auth.creator_sessions import hash_token
from app.config import Settings
from app.deps import Db
from app.errors import AppError
from app.models import AdminSession, KeyValue, utcnow

COOKIE_NAME = "__Host-ad_admin"
LIFETIME = timedelta(hours=12)
LAST_CODE_KEY = "admin_totp_last"
_HASHER = PasswordHasher()


def password_ok(settings: Settings, password: str) -> bool:
    try:
        return _HASHER.verify(settings.admin_password_hash.get_secret_value(), password)
    except (VerificationError, InvalidHashError):
        return False


async def code_ok(db: AsyncSession, settings: Settings, code: str, now: datetime) -> bool:
    """A code from the authenticator app, one step of drift either way, and each code only once."""
    totp = TOTP(settings.admin_totp_secret.get_secret_value())
    for drift in (-1, 0, 1):
        moment = now + timedelta(seconds=totp.interval * drift)
        if not hmac.compare_digest(totp.at(moment), code):
            continue
        counter = totp.timecode(moment)
        last = await db.get(KeyValue, LAST_CODE_KEY)
        if last is not None and int(last.value) >= counter:
            return False
        if last is None:
            db.add(KeyValue(key=LAST_CODE_KEY, value=str(counter)))
        else:
            last.value = str(counter)
        return True
    return False


async def create(db: AsyncSession, request: Request) -> str:
    token = secrets.token_urlsafe(32)
    now = utcnow()
    db.add(
        AdminSession(
            id_hash=hash_token(token),
            created_at=now,
            last_seen_at=now,
            expires_at=now + LIFETIME,
            ip=client_ip(request),
            user_agent=user_agent(request),
        )
    )
    await db.flush()
    return token


async def load(db: AsyncSession, request: Request) -> AdminSession | None:
    token = request.cookies.get(COOKIE_NAME)
    if not token or len(token) > 64:
        return None
    session = await db.scalar(select(AdminSession).where(AdminSession.id_hash == hash_token(token)))
    if session is None or session.expires_at <= utcnow():
        return None
    return session


def set_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=int(LIFETIME.total_seconds()),
        path="/",
        secure=True,
        httponly=True,
        samesite="strict",
    )


def clear_cookie(response: Response) -> None:
    response.delete_cookie(COOKIE_NAME, path="/", secure=True, httponly=True, samesite="strict")


async def require_admin(request: Request, db: Db) -> AdminSession:
    session = await load(db, request)
    if session is None:
        raise AppError(401, "admin_signed_out", "Sign in to the console.")
    return session
