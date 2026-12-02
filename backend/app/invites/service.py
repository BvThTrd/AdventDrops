from datetime import datetime
from typing import Any, Literal, cast

from sqlalchemy import CursorResult, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Keys, Settings
from app.invites import codes
from app.models import Calendar, InviteCode, utcnow

InviteStatus = Literal["active", "used_up", "expired", "revoked"]
MAX_USES_PER_INVITE = 1000


def status_of(invite: InviteCode, now: datetime) -> InviteStatus:
    if invite.revoked_at is not None:
        return "revoked"
    if invite.expires_at is not None and invite.expires_at <= now:
        return "expired"
    if invite.uses_left <= 0:
        return "used_up"
    return "active"


async def create_invite(
    db: AsyncSession,
    keys: Keys,
    label: str,
    max_uses: int,
    prefix: str,
    expires_at: datetime | None,
) -> tuple[InviteCode, str]:
    prefix = prefix.upper()
    if not codes.PREFIX_RE.fullmatch(prefix):
        raise ValueError("the prefix must be 2 to 10 letters")
    if not 1 <= max_uses <= MAX_USES_PER_INVITE:
        raise ValueError(f"uses must be between 1 and {MAX_USES_PER_INVITE}")
    parsed = codes.generate(prefix)
    invite = InviteCode(
        label=label,
        prefix=prefix,
        code_hmac=codes.lookup_hmac(keys.invite_lookup, parsed.body),
        code_enc=keys.invite_fernet.encrypt(parsed.display.encode()).decode(),
        max_uses=max_uses,
        uses_left=max_uses,
        expires_at=expires_at,
    )
    db.add(invite)
    await db.flush()
    return invite, parsed.display


def reveal_code(keys: Keys, invite: InviteCode) -> str:
    return keys.invite_fernet.decrypt(invite.code_enc.encode()).decode()


def invite_link(settings: Settings, code: str) -> str:
    return f"{settings.public_base_url}/join#{code}"


async def _lookup(db: AsyncSession, keys: Keys, raw_code: str) -> tuple[InviteCode | None, str]:
    parsed = codes.parse(raw_code)
    if parsed is None:
        return None, "malformed"
    invite = await db.scalar(
        select(InviteCode).where(
            InviteCode.code_hmac == codes.lookup_hmac(keys.invite_lookup, parsed.body)
        )
    )
    return (invite, "found") if invite is not None else (None, "unknown")


async def find_usable_invite(
    db: AsyncSession, keys: Keys, raw_code: str
) -> tuple[InviteCode | None, str]:
    """Returns the invite, or None and the real reason, which only goes to the audit log."""
    invite, reason = await _lookup(db, keys, raw_code)
    if invite is None:
        return None, reason
    status = status_of(invite, utcnow())
    if status != "active":
        return None, status
    return invite, "ok"


async def find_invite_for_join(
    db: AsyncSession, keys: Keys, raw_code: str
) -> tuple[InviteCode | None, str]:
    """An invite belongs to one person. Once it has no use left (spent or expired) it still lets
    its owner back in to manage the calendars made with it; a revoked one is refused outright."""
    invite, reason = await _lookup(db, keys, raw_code)
    if invite is None:
        return None, reason
    status = status_of(invite, utcnow())
    if status == "active":
        return invite, "ok"
    if status in {"used_up", "expired"} and await has_calendars(db, invite.id):
        return invite, "manage_only"
    return None, status


async def has_calendars(db: AsyncSession, invite_id: int) -> bool:
    found = await db.scalar(select(Calendar.id).where(Calendar.invite_id == invite_id).limit(1))
    return found is not None


async def consume_use(db: AsyncSession, invite_id: int, now: datetime) -> bool:
    """Takes one use in a single conditional UPDATE, so two racing requests cannot both win."""
    result = await db.execute(
        update(InviteCode)
        .where(
            InviteCode.id == invite_id,
            InviteCode.uses_left > 0,
            InviteCode.revoked_at.is_(None),
            or_(InviteCode.expires_at.is_(None), InviteCode.expires_at > now),
        )
        .values(uses_left=InviteCode.uses_left - 1, last_used_at=now)
    )
    return cast(CursorResult[Any], result).rowcount == 1
