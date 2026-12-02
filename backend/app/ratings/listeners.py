import hashlib
import hmac
import secrets

from fastapi import Request, Response

from app.config import Keys

COOKIE_NAME = "__Host-ad_listener"
# Browsers cap cookie lifetimes at 400 days.
LIFETIME_SECONDS = 400 * 24 * 3600


def listener_token(request: Request) -> str | None:
    token = request.cookies.get(COOKIE_NAME)
    if not token or len(token) > 64:
        return None
    return token


def new_listener_token() -> str:
    return secrets.token_urlsafe(32)


def listener_key(keys: Keys, token: str, calendar_id: int) -> str:
    """Keyed per calendar, so the table cannot link one browser's ratings across calendars."""
    message = f"{calendar_id}:{token}".encode()
    return hmac.new(keys.listener, message, hashlib.sha256).hexdigest()


def set_listener_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        max_age=LIFETIME_SECONDS,
        path="/",
        secure=True,
        httponly=True,
        samesite="lax",
    )
