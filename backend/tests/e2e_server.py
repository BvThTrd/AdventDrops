"""Runs the app for the browser tests.

Playwright generates the throwaway secrets once per run and passes them in the environment
(E2E_PORT, E2E_ADMIN_PATH, E2E_ADMIN_PASSWORD, E2E_TOTP_SECRET, E2E_INVITE_CODE), so the
tests and the server share them without writing anything but a temporary database.
"""

import asyncio
import os
import secrets
import tempfile
from pathlib import Path

import uvicorn
from argon2 import PasswordHasher

from app.cli import migrate
from app.config import BACKEND_DIR, Keys, Settings
from app.db import create_engine, create_sessionmaker
from app.invites import codes
from app.main import create_app
from app.models import InviteCode


async def seed_invite(settings: Settings, raw_code: str) -> None:
    parsed = codes.parse(raw_code)
    if parsed is None:
        raise SystemExit("E2E_INVITE_CODE is not a valid invite code")
    keys = Keys.from_settings(settings)
    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            db.add(
                InviteCode(
                    label="Browser tests",
                    prefix=parsed.prefix,
                    code_hmac=codes.lookup_hmac(keys.invite_lookup, parsed.body),
                    code_enc=keys.invite_fernet.encrypt(parsed.display.encode()).decode(),
                    max_uses=2,
                    uses_left=2,
                )
            )
            await db.commit()
    finally:
        await engine.dispose()


def main() -> None:
    port = int(os.environ["E2E_PORT"])
    workdir = Path(tempfile.mkdtemp(prefix="advent-e2e-"))
    hasher = PasswordHasher(time_cost=1, memory_cost=1024, parallelism=1)
    settings = Settings.model_validate(
        {
            "app_env": "development",
            "app_secret": secrets.token_urlsafe(48),
            "public_base_url": f"http://127.0.0.1:{port}",
            "admin_path": os.environ["E2E_ADMIN_PATH"],
            "admin_password_hash": hasher.hash(os.environ["E2E_ADMIN_PASSWORD"]),
            "admin_totp_secret": os.environ["E2E_TOTP_SECRET"],
            "database_path": workdir / "e2e.db",
            "static_dir": BACKEND_DIR.parent / "frontend" / "dist",
        }
    )
    migrate(settings)
    asyncio.run(seed_invite(settings, os.environ["E2E_INVITE_CODE"]))
    uvicorn.run(
        create_app(settings), host="127.0.0.1", port=port, server_header=False, log_level="warning"
    )


if __name__ == "__main__":
    main()
