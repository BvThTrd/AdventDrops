import asyncio
import secrets
from collections import defaultdict
from collections.abc import AsyncIterator
from pathlib import Path

import pyotp
import pytest
from argon2 import PasswordHasher
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth import pow
from app.config import Keys, Settings
from app.db import sqlite_url
from app.main import create_app
from app.models import Base
from app.routes import creator

ADMIN_PASSWORD = "correct horse battery staple"
TOTP_SECRET = pyotp.random_base32()
BASE_URL = "https://testserver"
FAST_HASHER = PasswordHasher(time_cost=1, memory_cost=1024, parallelism=1)


def make_settings(tmp_path: Path, **overrides: object) -> Settings:
    values: dict[str, object] = {
        "app_env": "test",
        "app_secret": secrets.token_urlsafe(48),
        "public_base_url": BASE_URL,
        "admin_password_hash": FAST_HASHER.hash(ADMIN_PASSWORD),
        "admin_totp_secret": TOTP_SECRET,
        "database_path": tmp_path / "test.db",
        "static_dir": tmp_path / "static",
    }
    values.update(overrides)
    return Settings.model_validate(values)


def create_schema(settings: Settings) -> None:
    engine = create_engine(sqlite_url(settings.database_path, driver=""))
    Base.metadata.create_all(engine)
    engine.dispose()


@pytest.fixture(autouse=True)
def fast_pow(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(pow, "BASE_DIFFICULTY", 200)
    monkeypatch.setattr(pow, "MAX_DIFFICULTY", 6400)


@pytest.fixture(autouse=True)
def fresh_calendar_locks(monkeypatch: pytest.MonkeyPatch) -> None:
    """The server keeps one lock per calendar for its whole life, on its one event loop. Each test
    runs its own loop and numbers calendars from 1 again, so it starts with locks of its own: a
    lock an earlier test had to wait on stays tied to that test's loop."""
    monkeypatch.setattr(creator, "_calendar_locks", defaultdict(asyncio.Lock))


@pytest.fixture
def settings(tmp_path: Path) -> Settings:
    return make_settings(tmp_path)


@pytest.fixture
def keys(settings: Settings) -> Keys:
    return Keys.from_settings(settings)


@pytest.fixture
def app(settings: Settings) -> FastAPI:
    create_schema(settings)
    return create_app(settings)


@pytest.fixture
async def client(app: FastAPI) -> AsyncIterator[AsyncClient]:
    async with LifespanManager(app):
        transport = ASGITransport(app=app)
        async with AsyncClient(
            transport=transport, base_url=BASE_URL, headers={"origin": BASE_URL}
        ) as http:
            yield http


@pytest.fixture
async def db(app: FastAPI, client: AsyncClient) -> AsyncIterator[AsyncSession]:
    async with app.state.sessionmaker() as session:
        yield session
