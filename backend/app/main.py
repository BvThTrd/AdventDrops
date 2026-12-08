import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

import httpx
from fastapi import FastAPI, Request
from sqlalchemy import select

from app.config import Keys, Settings, keeps_secure_cookies
from app.core.rate_limit import SlidingWindowLimiter
from app.db import create_engine, create_sessionmaker
from app.errors import install_error_handlers
from app.maintenance import run_maintenance_loop
from app.middleware import (
    RequestIdMiddleware,
    SecurityHeadersMiddleware,
    UnhandledErrorMiddleware,
)
from app.models import Calendar
from app.resolver.safe_http import SafeHttp, Throttle
from app.resolver.service import Resolver
from app.resolver.sources.spotify_api import SpotifyApi
from app.resolver.sources.ytmusic import YouTubeMusic
from app.routes import access, admin, creator, public
from app.web import Frontend, install_admin_frontend, install_public_frontend

logger = logging.getLogger("app.main")


async def calendar_preview(request: Request, slug: str) -> tuple[str, str] | None:
    async with request.app.state.sessionmaker() as db:
        calendar = await db.scalar(
            select(Calendar).where(Calendar.slug == slug, Calendar.status == "published")
        )
    if calendar is None:
        return None
    return calendar.title, f"A musical advent calendar from {calendar.from_name}"


def build_resolver(settings: Settings, client: httpx.AsyncClient) -> Resolver:
    throttle = Throttle()
    spotify = (
        SpotifyApi(settings.spotify_client_id, settings.spotify_client_secret.get_secret_value())
        if settings.spotify_client_id and settings.spotify_client_secret
        else None
    )
    return Resolver(
        SafeHttp(client, throttle),
        YouTubeMusic(throttle),
        itunes_country=settings.itunes_country,
        songlink_enabled=settings.songlink_page_enabled,
        spotify_api=spotify,
    )


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()  # type: ignore[call-arg]
    if not keeps_secure_cookies(settings.public_base_url):
        logger.warning(
            "PUBLIC_BASE_URL=%s is plain http on a non-local address: browsers will refuse "
            "the sign-in cookie, so nobody can join. Use https:// or http://127.0.0.1.",
            settings.public_base_url,
        )
    frontend = Frontend(settings.static_dir)

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_engine(settings.database_path)
        app.state.engine = engine
        app.state.sessionmaker = create_sessionmaker(engine)
        http_client = httpx.AsyncClient()
        app.state.resolver = build_resolver(settings, http_client)
        maintenance = asyncio.create_task(run_maintenance_loop(app.state.sessionmaker))
        try:
            yield
        finally:
            maintenance.cancel()
            await http_client.aclose()
            await engine.dispose()

    app = FastAPI(
        title="Advent Drops",
        lifespan=lifespan,
        docs_url=None,
        redoc_url=None,
        openapi_url=None,
    )
    app.state.settings = settings
    app.state.keys = Keys.from_settings(settings)
    app.state.public_limiter = SlidingWindowLimiter(limit=120, window_seconds=60)
    app.state.report_limiter = SlidingWindowLimiter(limit=5, window_seconds=3600)
    app.state.rating_limiter = SlidingWindowLimiter(limit=60, window_seconds=60)
    app.state.listener_limiter = SlidingWindowLimiter(limit=20, window_seconds=3600)
    app.state.open_limiter = SlidingWindowLimiter(limit=30, window_seconds=60)
    install_error_handlers(app)
    app.add_middleware(UnhandledErrorMiddleware)
    app.add_middleware(
        SecurityHeadersMiddleware,
        admin_prefix=settings.admin_prefix,
        hsts=settings.is_production,
    )
    app.add_middleware(RequestIdMiddleware)

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> dict[str, bool]:
        return {"ok": True}

    app.include_router(access.router)
    app.include_router(creator.router)
    app.include_router(public.router)
    app.include_router(admin.router)
    install_admin_frontend(app, settings, frontend)
    install_public_frontend(app, settings, frontend, calendar_preview)
    return app
