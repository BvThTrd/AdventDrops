"""Runs the app for the browser tests, with throwaway secrets and a seeded invite.

Usage: uv run python -m tests.e2e_server <state-file> [port]
The state file receives the admin path, credentials and invite code the tests need.
"""

import asyncio
import json
import secrets
import sys
import tempfile
from pathlib import Path
from typing import Any

import pyotp
import uvicorn
from argon2 import PasswordHasher

from app.cli import migrate
from app.config import BACKEND_DIR, Keys, Settings
from app.db import create_engine, create_sessionmaker
from app.invites import service
from app.main import create_app


async def seed(settings: Settings) -> dict[str, Any]:
    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            _, code = await service.create_invite(
                db, Keys.from_settings(settings), "Browser tests", 2, "NOEL", None
            )
            await db.commit()
    finally:
        await engine.dispose()
    return {"inviteCode": code, "inviteLink": service.invite_link(settings, code)}


def main() -> None:
    state_file = Path(sys.argv[1]).resolve()
    port = int(sys.argv[2]) if len(sys.argv) > 2 else 8799
    workdir = Path(tempfile.mkdtemp(prefix="advent-e2e-"))
    password = secrets.token_urlsafe(12)
    totp_secret = pyotp.random_base32()
    settings = Settings.model_validate(
        {
            "app_env": "development",
            "app_secret": secrets.token_urlsafe(48),
            "public_base_url": f"http://127.0.0.1:{port}",
            "admin_path": secrets.token_urlsafe(24),
            "admin_password_hash": PasswordHasher(
                time_cost=1, memory_cost=1024, parallelism=1
            ).hash(password),
            "admin_totp_secret": totp_secret,
            "database_path": workdir / "e2e.db",
            "static_dir": BACKEND_DIR.parent / "frontend" / "dist",
        }
    )
    migrate(settings)
    state = {
        "baseUrl": settings.public_base_url,
        "adminPath": settings.admin_path.get_secret_value(),
        "adminPassword": password,
        "totpSecret": totp_secret,
        **asyncio.run(seed(settings)),
    }
    state_file.write_text(json.dumps(state, indent=2), encoding="utf-8")
    uvicorn.run(
        create_app(settings), host="127.0.0.1", port=port, server_header=False, log_level="warning"
    )


if __name__ == "__main__":
    main()
