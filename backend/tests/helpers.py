from typing import Any

from altcha.v1 import solve_challenge
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Keys
from app.invites import service
from app.models import InviteCode
from tests.conftest import BASE_URL


async def pow_solution(
    client: AsyncClient, purpose: str = "join", path: str = "/api/pow/challenge"
) -> dict[str, Any]:
    response = await client.get(path, params={"purpose": purpose})
    assert response.status_code == 200, response.text
    challenge = response.json()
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


async def create_invite(
    db: AsyncSession, keys: Keys, uses: int = 2, prefix: str = "NOEL", label: str = "Test"
) -> tuple[InviteCode, str]:
    invite, code = await service.create_invite(db, keys, label, uses, prefix, None)
    await db.commit()
    return invite, code


def client_from(app: FastAPI, ip: str, **headers: str) -> AsyncClient:
    """A client whose TCP peer is `ip`; the app lifespan must already be running."""
    return AsyncClient(
        transport=ASGITransport(app=app, client=(ip, 40000)),
        base_url=BASE_URL,
        headers={"origin": BASE_URL, **headers},
    )


async def join(client: AsyncClient, code: str, switch: bool = False) -> Any:
    body: dict[str, Any] = {"code": code, "pow": await pow_solution(client)}
    if switch:
        body["switch"] = True
    return await client.post("/api/join", json=body)
