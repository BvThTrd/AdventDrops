import time
from datetime import UTC, datetime, timedelta
from typing import Any, cast

from altcha.v1 import (
    ChallengeOptions,
    PayloadType,
    create_challenge,
    extract_params,
    verify_solution,
)
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import PowUsed

BASE_DIFFICULTY = 50_000
MAX_DIFFICULTY = 5_000_000
CHALLENGE_TTL = timedelta(minutes=5)


def difficulty_for(ip_failures: int, breaker: bool) -> int:
    """Doubles the expected work with each recent failure from the same IP."""
    if breaker:
        return MAX_DIFFICULTY
    return min(BASE_DIFFICULTY * 2**ip_failures, MAX_DIFFICULTY)


def issue_challenge(key: bytes, purpose: str, max_number: int) -> dict[str, Any]:
    challenge = create_challenge(
        ChallengeOptions(
            hmac_key=key,
            max_number=max_number,
            expires=datetime.now(UTC) + CHALLENGE_TTL,
            params={"p": purpose, "d": str(max_number)},
        )
    )
    return {
        "algorithm": challenge.algorithm,
        "challenge": challenge.challenge,
        "maxnumber": challenge.max_number,
        "salt": challenge.salt,
        "signature": challenge.signature,
    }


async def redeem(
    db: AsyncSession, key: bytes, payload: dict[str, Any], purpose: str, required: int
) -> bool:
    """Valid, unexpired, issued for this purpose at the current difficulty, and never used."""
    typed_payload = cast(PayloadType, payload)
    valid, _ = verify_solution(typed_payload, key, check_expires=True)
    if not valid:
        return False
    params = extract_params(typed_payload)
    if params.get("p") != [purpose]:
        return False
    try:
        difficulty = int(params.get("d", ["0"])[0])
        expires_at = float(params["expires"][0])
    except (KeyError, ValueError):
        return False
    if difficulty < required:
        return False
    inserted = await db.scalar(
        insert(PowUsed)
        .values(signature=payload["signature"], expires_at=max(expires_at, time.time()))
        .on_conflict_do_nothing()
        .returning(PowUsed.signature)
    )
    return inserted is not None
