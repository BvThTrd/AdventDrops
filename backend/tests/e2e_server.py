"""Runs the app for the browser tests.

Playwright generates the throwaway secrets once per run and passes them in the environment
(E2E_PORT, E2E_ADMIN_PASSWORD, E2E_TOTP_SECRET, E2E_INVITE_CODE, E2E_FRIEND_INVITE_CODE), so the
tests and the server share them without writing anything but a temporary database.
"""

import asyncio
import os
import re
import secrets
import tempfile
from pathlib import Path
from typing import Any

import uvicorn
from argon2 import PasswordHasher

from app.cli import migrate
from app.config import BACKEND_DIR, Keys, Settings
from app.db import create_engine, create_sessionmaker
from app.invites import codes
from app.main import create_app
from app.models import InviteCode
from app.resolver.service import ResolveError
from app.routes import creator

# The screenshot tour uses tracks 401 to 413. They bill real-looking names, long ones included, so
# the poster is judged on the names it will carry; every other track is "Test Artist".
TOUR_ARTISTS = {
    "401": "Mariah Carey",
    "402": "Bing Crosby & The Andrews Sisters",
    "403": "Wham!",
    "404": "Brenda Lee",
    "405": "Kelly Clarkson",
    "406": "Michael Bubl\u00e9",
    "407": "Ariana Grande",
    "408": "Pentatonix",
    "409": "Jos\u00e9 Feliciano",
    "410": "The Ronettes",
    "411": "Darlene Love",
    "412": "Frank Sinatra",
    "413": "Nat King Cole",
}


async def fake_remember(db: Any, resolver: Any, track: Any, platform: str, ref: Any) -> bool:
    """Pasted links stay on their calendar: checking them would read the live platforms."""
    return False


async def fake_resolve(db: Any, resolver: Any, url: str, session_id: int, quota: int) -> Any:
    """Deterministic songs, so browser tests never depend on the live music platforms."""
    numbers = re.findall(r"\d+", url)
    if not numbers or "amazon" in url:
        raise ResolveError("amazon_source" if "amazon" in url else "not_a_track")
    number = numbers[-1]
    deezer = f"https://www.deezer.com/track/{number}"
    return {
        "source_platform": "deezer",
        "source_url": deezer,
        "title": f"E2E Song {number}",
        "artist": TOUR_ARTISTS.get(number, "Test Artist"),
        "duration_ms": 180_000,
        "artwork_url": None,
        "isrc": None,
        "links": {
            "deezer": {"url": deezer, "badge": "exact", "method": "source", "id": number},
            "spotify": {
                "url": "https://open.spotify.com/search/test",
                "badge": "search",
                "method": "search",
            },
        },
    }


async def seed_invite(settings: Settings, raw_code: str, label: str) -> None:
    parsed = codes.parse(raw_code)
    if parsed is None:
        raise SystemExit(f"The invite code for {label} is not valid")
    keys = Keys.from_settings(settings)
    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            db.add(
                InviteCode(
                    label=label,
                    prefix=parsed.prefix,
                    code_hmac=codes.lookup_hmac(keys.invite_lookup, parsed.body),
                    code_enc=keys.invite_fernet.encrypt(parsed.display.encode()).decode(),
                    max_uses=100,
                    uses_left=100,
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
            "admin_password_hash": hasher.hash(os.environ["E2E_ADMIN_PASSWORD"]),
            "admin_totp_secret": os.environ["E2E_TOTP_SECRET"],
            "database_path": workdir / "e2e.db",
            "static_dir": BACKEND_DIR.parent / "frontend" / "dist",
        }
    )
    migrate(settings)
    asyncio.run(seed_invite(settings, os.environ["E2E_INVITE_CODE"], "Browser tests"))
    # Michelle creates with her own invite and receives the calendars the tests publish.
    asyncio.run(seed_invite(settings, os.environ["E2E_FRIEND_INVITE_CODE"], "Michelle"))
    if os.environ.get("E2E_LIVE_RESOLVER") != "1":
        creator.resolve_for_creator = fake_resolve
        creator.remember = fake_remember
    uvicorn.run(
        create_app(settings), host="127.0.0.1", port=port, server_header=False, log_level="warning"
    )


if __name__ == "__main__":
    main()
