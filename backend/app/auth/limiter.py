import math
import time
from dataclasses import dataclass
from typing import Any, cast

from sqlalchemy import CursorResult, case, delete, select, update
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.client_ip import network_of
from app.models import AttemptLimit


@dataclass(frozen=True)
class Rule:
    window: int
    threshold: int
    lockable: bool


IP_RULE = Rule(window=15 * 60, threshold=5, lockable=True)
NETWORK_RULE = Rule(window=60 * 60, threshold=20, lockable=True)
GLOBAL_RULE = Rule(window=60 * 60, threshold=50, lockable=False)
LOCKOUT_LADDER = (15 * 60, 60 * 60, 6 * 3600, 24 * 3600)
# Longer than the longest lockout, so sitting one out never resets the ladder by itself.
LEVEL_RESET_AFTER = 48 * 3600
GLOBAL_BUCKET = "global"


@dataclass(frozen=True)
class AttemptStatus:
    locked_until: float
    ip_failures: int
    breaker: bool

    @property
    def locked(self) -> bool:
        return self.locked_until > time.time()

    @property
    def retry_after(self) -> int:
        return max(1, math.ceil(self.locked_until - time.time()))


def buckets_for(ip: str) -> list[tuple[str, Rule]]:
    return [
        (f"ip:{ip}", IP_RULE),
        (f"net:{network_of(ip)}", NETWORK_RULE),
        (GLOBAL_BUCKET, GLOBAL_RULE),
    ]


def _failures_in_window(row: AttemptLimit | None, rule: Rule, now: float) -> int:
    if row is None or row.window_start < now - rule.window:
        return 0
    return row.failures


async def get_status(db: AsyncSession, ip: str) -> AttemptStatus:
    now = time.time()
    buckets = buckets_for(ip)
    rows = {
        row.bucket: row
        for row in await db.scalars(
            select(AttemptLimit).where(AttemptLimit.bucket.in_([name for name, _ in buckets]))
        )
    }
    locked_until = max(
        (
            row.locked_until
            for name, rule in buckets
            if rule.lockable and (row := rows.get(name)) is not None
        ),
        default=0.0,
    )
    ip_name, ip_rule = buckets[0]
    return AttemptStatus(
        locked_until=locked_until if locked_until > now else 0.0,
        ip_failures=_failures_in_window(rows.get(ip_name), ip_rule, now),
        breaker=_failures_in_window(rows.get(GLOBAL_BUCKET), GLOBAL_RULE, now)
        >= GLOBAL_RULE.threshold,
    )


async def record_failure(db: AsyncSession, ip: str) -> None:
    now = time.time()
    for name, rule in buckets_for(ip):
        window_over = AttemptLimit.window_start < now - rule.window
        statement = (
            insert(AttemptLimit)
            .values(
                bucket=name,
                window_start=now,
                failures=1,
                locked_until=0,
                lockout_level=0,
                last_failure_at=now,
            )
            .on_conflict_do_update(
                index_elements=[AttemptLimit.bucket],
                set_={
                    "failures": case((window_over, 1), else_=AttemptLimit.failures + 1),
                    "window_start": case((window_over, now), else_=AttemptLimit.window_start),
                    "lockout_level": case(
                        (AttemptLimit.last_failure_at < now - LEVEL_RESET_AFTER, 0),
                        else_=AttemptLimit.lockout_level,
                    ),
                    "last_failure_at": now,
                },
            )
            .returning(AttemptLimit.failures, AttemptLimit.lockout_level)
        )
        failures, level = (await db.execute(statement)).one()
        if rule.lockable and failures >= rule.threshold:
            duration = LOCKOUT_LADDER[min(level, len(LOCKOUT_LADDER) - 1)]
            await db.execute(
                update(AttemptLimit)
                .where(AttemptLimit.bucket == name, AttemptLimit.failures >= rule.threshold)
                .values(
                    locked_until=now + duration,
                    lockout_level=AttemptLimit.lockout_level + 1,
                    failures=0,
                    window_start=now,
                )
            )


async def active_buckets(db: AsyncSession) -> list[AttemptLimit]:
    now = time.time()
    rows = await db.scalars(
        select(AttemptLimit)
        .where(
            (AttemptLimit.locked_until > now)
            | (AttemptLimit.last_failure_at > now - LEVEL_RESET_AFTER)
        )
        .order_by(AttemptLimit.locked_until.desc(), AttemptLimit.last_failure_at.desc())
    )
    return list(rows)


async def clear_bucket(db: AsyncSession, bucket: str) -> bool:
    result = await db.execute(delete(AttemptLimit).where(AttemptLimit.bucket == bucket))
    return cast(CursorResult[Any], result).rowcount > 0
