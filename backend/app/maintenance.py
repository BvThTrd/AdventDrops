import asyncio
import logging
from datetime import datetime, timedelta

from sqlalchemy import delete, update
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.auth.limiter import LEVEL_RESET_AFTER
from app.models import (
    AdminSession,
    AttemptLimit,
    AuthEvent,
    CreatorSession,
    LookupUsage,
    PowUsed,
    ResolveCache,
    utcnow,
)

logger = logging.getLogger("app.maintenance")

PERSONAL_DATA_RETENTION = timedelta(days=30)
CACHE_RETENTION = timedelta(days=30)
INTERVAL_SECONDS = 3600


async def purge(db: AsyncSession, now: datetime | None = None) -> None:
    now = now or utcnow()
    epoch = now.timestamp()
    cutoff = now - PERSONAL_DATA_RETENTION
    await db.execute(delete(CreatorSession).where(CreatorSession.expires_at < now))
    await db.execute(delete(AdminSession).where(AdminSession.expires_at < now))
    await db.execute(delete(AuthEvent).where(AuthEvent.at < cutoff))
    await db.execute(delete(PowUsed).where(PowUsed.expires_at < epoch))
    await db.execute(
        delete(AttemptLimit).where(
            AttemptLimit.locked_until < epoch,
            AttemptLimit.last_failure_at < epoch - LEVEL_RESET_AFTER,
        )
    )
    await db.execute(
        update(CreatorSession)
        .where(CreatorSession.created_at < cutoff, CreatorSession.ip.is_not(None))
        .values(ip=None, user_agent=None)
    )
    await db.execute(delete(ResolveCache).where(ResolveCache.fetched_at < now - CACHE_RETENTION))
    await db.execute(delete(LookupUsage).where(LookupUsage.day < (now - timedelta(days=7)).date()))
    await db.commit()


async def run_maintenance_loop(sessionmaker: async_sessionmaker[AsyncSession]) -> None:
    while True:
        await asyncio.sleep(INTERVAL_SECONDS)
        try:
            async with sessionmaker() as db:
                await purge(db)
        except Exception:
            # The loop must outlive a transient failure (for example a locked database);
            # the error is logged with its traceback, the next run retries.
            logger.exception("maintenance run failed")
