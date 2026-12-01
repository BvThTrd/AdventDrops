import asyncio
from datetime import timedelta

import pytest
from fastapi import FastAPI
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Keys
from app.invites import service
from app.models import InviteCode, utcnow
from tests.helpers import create_invite


async def test_create_validates_prefix_and_uses(db: AsyncSession, keys: Keys) -> None:
    with pytest.raises(ValueError, match="prefix"):
        await service.create_invite(db, keys, "x", 1, "N0EL", None)
    with pytest.raises(ValueError, match="uses"):
        await service.create_invite(db, keys, "x", 0, "NOEL", None)
    invite, code = await service.create_invite(db, keys, "Family", 3, "famille", None)
    assert invite.prefix == "FAMILLE"
    assert code.startswith("FAMILLE-")
    assert service.reveal_code(keys, invite) == code
    assert code not in invite.code_enc
    assert code.replace("-", "") not in invite.code_hmac


async def test_status_transitions(db: AsyncSession, keys: Keys) -> None:
    invite, _ = await create_invite(db, keys, uses=1)
    now = utcnow()
    assert service.status_of(invite, now) == "active"
    invite.expires_at = now - timedelta(seconds=1)
    assert service.status_of(invite, now) == "expired"
    invite.expires_at = None
    invite.uses_left = 0
    assert service.status_of(invite, now) == "used_up"
    invite.revoked_at = now
    assert service.status_of(invite, now) == "revoked"


async def test_find_usable_invite_reports_the_real_reason(db: AsyncSession, keys: Keys) -> None:
    invite, code = await create_invite(db, keys)
    assert await service.find_usable_invite(db, keys, code.lower()) == (invite, "ok")
    assert (await service.find_usable_invite(db, keys, "nonsense"))[1] == "malformed"
    other = service.codes.generate("NOEL").display
    assert (await service.find_usable_invite(db, keys, other))[1] == "unknown"
    invite.revoked_at = utcnow()
    await db.commit()
    assert (await service.find_usable_invite(db, keys, code))[1] == "revoked"


async def test_consume_use_never_goes_below_zero(db: AsyncSession, keys: Keys) -> None:
    invite, _ = await create_invite(db, keys, uses=2)
    now = utcnow()
    assert await service.consume_use(db, invite.id, now)
    assert await service.consume_use(db, invite.id, now)
    assert not await service.consume_use(db, invite.id, now)
    await db.commit()
    await db.refresh(invite)
    assert invite.uses_left == 0
    assert invite.last_used_at is not None


async def test_racing_consumers_share_the_last_use(
    app: FastAPI, db: AsyncSession, keys: Keys
) -> None:
    invite, _ = await create_invite(db, keys, uses=1)

    async def attempt() -> bool:
        async with app.state.sessionmaker() as session:
            won = await service.consume_use(session, invite.id, utcnow())
            await session.commit()
            return won

    results = await asyncio.gather(*(attempt() for _ in range(5)))
    assert results.count(True) == 1
    refreshed = await db.get(InviteCode, invite.id, populate_existing=True)
    assert refreshed is not None
    assert refreshed.uses_left == 0
