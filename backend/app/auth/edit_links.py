import re
import secrets

from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.creator_sessions import hash_token
from app.config import Settings
from app.models import Calendar, CalendarAccess

TOKEN_RE = re.compile(r"[A-Za-z0-9_-]{43}")


def new_edit_token() -> tuple[str, str]:
    token = secrets.token_urlsafe(32)
    return token, hash_token(token)


def edit_link(settings: Settings, token: str) -> str:
    return f"{settings.public_base_url}/edit#{token}"


async def find_calendar(db: AsyncSession, token: str) -> Calendar | None:
    if not TOKEN_RE.fullmatch(token):
        return None
    return await db.scalar(
        select(Calendar).where(
            Calendar.edit_token_hash == hash_token(token), Calendar.status != "disabled"
        )
    )


async def rotate(db: AsyncSession, calendar: Calendar) -> str:
    """New edit link; the old one stops working and every browser it opened loses access."""
    token, token_hash = new_edit_token()
    calendar.edit_token_hash = token_hash
    await db.execute(delete(CalendarAccess).where(CalendarAccess.calendar_id == calendar.id))
    return token
