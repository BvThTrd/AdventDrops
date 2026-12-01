import asyncio

from fastapi import Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import audit, limiter, pow
from app.auth.client_ip import client_ip
from app.config import Keys
from app.errors import AppError
from app.schemas import PowSolution

BREAKER_DELAY_SECONDS = 2.0


def locked_error(status: limiter.AttemptStatus) -> AppError:
    return AppError(
        429,
        "locked",
        "Too many attempts. Try again later.",
        headers={"Retry-After": str(status.retry_after)},
        extra={"retry_after": status.retry_after},
    )


async def challenge_for(db: AsyncSession, request: Request, keys: Keys, purpose: str) -> dict:
    status = await limiter.get_status(db, client_ip(request))
    if status.locked:
        raise locked_error(status)
    difficulty = pow.difficulty_for(status.ip_failures, status.breaker)
    return pow.issue_challenge(keys.pow_hmac, purpose, difficulty)


async def check_attempt(
    db: AsyncSession, request: Request, keys: Keys, solution: PowSolution, purpose: str
) -> str:
    """Lockouts, then a fresh proof-of-work, then the breaker delay. Returns the client IP."""
    ip = client_ip(request)
    status = await limiter.get_status(db, ip)
    if status.locked:
        raise locked_error(status)
    required = pow.difficulty_for(status.ip_failures, status.breaker)
    if not await pow.redeem(db, keys.pow_hmac, solution.model_dump(), purpose, required):
        raise AppError(400, "pow_invalid", "The check expired. Please try again.")
    await db.commit()
    if status.breaker:
        await asyncio.sleep(BREAKER_DELAY_SECONDS)
    return ip


async def fail_attempt(db: AsyncSession, request: Request, ip: str, kind: str, detail: str) -> None:
    await limiter.record_failure(db, ip)
    audit.record(db, request, kind, detail)
    await db.commit()
