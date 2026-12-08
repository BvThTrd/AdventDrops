from datetime import UTC, datetime, timedelta
from typing import Any

import pytest
import time_machine
from altcha.v1 import solve_challenge
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import pow

KEY = b"k" * 32


def solved(purpose: str = "join", max_number: int = 400, key: bytes = KEY) -> dict[str, Any]:
    challenge = pow.issue_challenge(key, purpose, max_number)
    solution = solve_challenge(
        challenge["challenge"], challenge["salt"], challenge["algorithm"], challenge["maxnumber"]
    )
    assert solution is not None
    return {
        "algorithm": challenge["algorithm"],
        "challenge": challenge["challenge"],
        "number": solution.number,
        "salt": challenge["salt"],
        "signature": challenge["signature"],
    }


def test_difficulty_doubles_and_caps() -> None:
    assert pow.difficulty_for(0, False) == pow.BASE_DIFFICULTY
    assert pow.difficulty_for(1, False) == 2 * pow.BASE_DIFFICULTY
    assert pow.difficulty_for(3, False) == 8 * pow.BASE_DIFFICULTY
    assert pow.difficulty_for(50, False) == pow.MAX_DIFFICULTY
    assert pow.difficulty_for(0, True) == pow.MAX_DIFFICULTY


async def test_valid_solution_is_accepted_once(db: AsyncSession) -> None:
    payload = solved()
    assert await pow.redeem(db, KEY, payload, "join", 400)
    assert not await pow.redeem(db, KEY, payload, "join", 400)


@pytest.mark.parametrize(
    ("change", "purpose", "required", "key"),
    [
        ({}, "edit", 400, KEY),
        ({}, "join", 800, KEY),
        ({}, "join", 400, b"x" * 32),
        ({"number": -1}, "join", 400, KEY),
        ({"salt": "tampered&"}, "join", 400, KEY),
        ({"signature": "0" * 64}, "join", 400, KEY),
    ],
)
async def test_invalid_solutions_are_refused(
    db: AsyncSession, change: dict[str, Any], purpose: str, required: int, key: bytes
) -> None:
    payload = solved() | change
    assert not await pow.redeem(db, key, payload, purpose, required)


async def test_expired_challenge_is_refused(db: AsyncSession) -> None:
    with time_machine.travel(datetime(2026, 12, 1, 9, 0, tzinfo=UTC), tick=False) as clock:
        payload = solved()
        clock.shift(pow.CHALLENGE_TTL + timedelta(seconds=1))
        assert not await pow.redeem(db, KEY, payload, "join", 400)
