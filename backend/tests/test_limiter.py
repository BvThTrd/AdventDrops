from datetime import UTC, datetime, timedelta

import time_machine
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import limiter, pow

START = datetime(2026, 12, 1, 12, 0, tzinfo=UTC)


async def fail(db: AsyncSession, ip: str, times: int = 1) -> None:
    for _ in range(times):
        await limiter.record_failure(db, ip)
    await db.commit()


async def test_ip_lockout_ladder(db: AsyncSession) -> None:
    ip = "198.51.100.10"
    with time_machine.travel(START, tick=False) as clock:
        await fail(db, ip, 4)
        status = await limiter.get_status(db, ip)
        assert not status.locked
        assert status.ip_failures == 4

        for expected_minutes in (15, 60, 360, 1440, 1440):
            await fail(db, ip)
            status = await limiter.get_status(db, ip)
            assert status.locked
            assert status.retry_after == expected_minutes * 60
            clock.shift(timedelta(minutes=expected_minutes, seconds=1))
            assert not (await limiter.get_status(db, ip)).locked
            await fail(db, ip, 4)


async def test_ladder_resets_after_two_quiet_days(db: AsyncSession) -> None:
    ip = "198.51.100.11"
    with time_machine.travel(START, tick=False) as clock:
        await fail(db, ip, 5)
        clock.shift(timedelta(minutes=16))
        await fail(db, ip, 5)
        assert (await limiter.get_status(db, ip)).retry_after == 3600
        clock.shift(timedelta(days=2, seconds=1))
        await fail(db, ip, 5)
        assert (await limiter.get_status(db, ip)).retry_after == 15 * 60


async def test_failures_expire_with_the_window(db: AsyncSession) -> None:
    ip = "198.51.100.12"
    with time_machine.travel(START, tick=False) as clock:
        await fail(db, ip, 4)
        clock.shift(timedelta(minutes=16))
        assert (await limiter.get_status(db, ip)).ip_failures == 0
        await fail(db, ip, 4)
        assert not (await limiter.get_status(db, ip)).locked


async def test_network_lockout_catches_rotating_addresses(db: AsyncSession) -> None:
    with time_machine.travel(START, tick=False):
        for host in range(20):
            await fail(db, f"203.0.113.{host}")
        assert (await limiter.get_status(db, "203.0.113.200")).locked
        assert not (await limiter.get_status(db, "203.0.114.1")).locked

        for host in range(20):
            await fail(db, f"2001:db8:aa:bb::{host + 1:x}")
        assert (await limiter.get_status(db, "2001:db8:aa:bb::ffff")).locked
        assert not (await limiter.get_status(db, "2001:db8:aa:cc::1")).locked


async def test_global_breaker_raises_difficulty_everywhere(db: AsyncSession) -> None:
    with time_machine.travel(START, tick=False) as clock:
        for index in range(limiter.GLOBAL_RULE.threshold):
            await fail(db, f"192.0.{index}.1")
        status = await limiter.get_status(db, "198.18.0.1")
        assert status.breaker
        assert not status.locked
        assert pow.difficulty_for(status.ip_failures, status.breaker) == pow.MAX_DIFFICULTY
        clock.shift(timedelta(hours=1, seconds=1))
        assert not (await limiter.get_status(db, "198.18.0.1")).breaker


async def test_admin_can_list_and_clear_buckets(db: AsyncSession) -> None:
    with time_machine.travel(START, tick=False):
        await fail(db, "198.51.100.13", 5)
        names = {row.bucket for row in await limiter.active_buckets(db)}
        assert {"ip:198.51.100.13", "net:198.51.100.0/24", "global"} <= names
        assert await limiter.clear_bucket(db, "ip:198.51.100.13")
        await db.commit()
        assert not (await limiter.get_status(db, "198.51.100.13")).locked
