import re
from collections.abc import Awaitable, Callable
from html import escape
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, HTMLResponse, RedirectResponse, Response
from fastapi.staticfiles import StaticFiles

from app.config import Settings
from app.errors import not_found_response

OG_PLACEHOLDER = "<!--og-->"
FALLBACK_INDEX = (
    '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Advent Drops</title>'
    f"{OG_PLACEHOLDER}</head><body><p>The pages are not built yet.</p></body></html>"
)
SPA_ROUTES = tuple(
    re.compile(pattern)
    for pattern in (
        r"/",
        r"/join",
        r"/edit",
        r"/my",
        r"/new",
        r"/privacy",
        r"/studio/\d{1,10}",
        r"/studio/\d{1,10}/preview",
        r"/studio/\d{1,10}/stats",
        r"/c/[A-Za-z0-9]{12}",
    )
)
CALENDAR_ROUTE = re.compile(r"/c/(?P<slug>[A-Za-z0-9]{12})")
ALL_METHODS = ["GET", "HEAD", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"]

type OgLookup = Callable[[Request, str], Awaitable[tuple[str, str] | None]]


class Frontend:
    def __init__(self, static_dir: Path) -> None:
        self.public_dir = static_dir / "public"
        self.admin_dir = static_dir / "admin"
        self.public_index = _read_or(self.public_dir / "index.html", FALLBACK_INDEX)
        self.admin_index = _read_or(self.admin_dir / "index.html", FALLBACK_INDEX)
        self.public_files = (
            {p.name: p for p in self.public_dir.iterdir() if p.is_file() and p.name != "index.html"}
            if self.public_dir.is_dir()
            else {}
        )

    def render_public(
        self,
        settings: Settings,
        path: str,
        title: str,
        description: str,
        manifest_slug: str | None = None,
    ) -> str:
        manifest = (
            [f'<link rel="manifest" href="/api/c/{manifest_slug}/manifest.webmanifest">']
            if manifest_slug
            else []
        )
        tags = "".join(
            (
                *manifest,
                '<meta property="og:type" content="website">',
                '<meta property="og:site_name" content="Advent Drops">',
                f'<meta property="og:title" content="{escape(title)}">',
                f'<meta property="og:description" content="{escape(description)}">',
                f'<meta property="og:url" content="{escape(settings.public_base_url + path)}">',
                f'<meta property="og:image" content="{escape(settings.public_base_url)}/og.png">',
                '<meta name="twitter:card" content="summary_large_image">',
            )
        )
        return self.public_index.replace(OG_PLACEHOLDER, tags, 1)


def _read_or(path: Path, fallback: str) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else fallback


def install_admin_frontend(app: FastAPI, settings: Settings, frontend: Frontend) -> None:
    prefix = settings.admin_prefix
    if (frontend.admin_dir / "assets").is_dir():
        app.mount(
            f"{prefix}/assets",
            StaticFiles(directory=frontend.admin_dir / "assets"),
            name="admin-assets",
        )

    @app.get(prefix, include_in_schema=False)
    async def _admin_redirect() -> Response:
        return RedirectResponse(f"{prefix}/", status_code=308)

    @app.get(f"{prefix}/", include_in_schema=False)
    async def _admin_index() -> Response:
        return HTMLResponse(frontend.admin_index)


def install_public_frontend(
    app: FastAPI, settings: Settings, frontend: Frontend, og_lookup: OgLookup
) -> None:
    if (frontend.public_dir / "assets").is_dir():
        app.mount(
            "/assets",
            StaticFiles(directory=frontend.public_dir / "assets"),
            name="public-assets",
        )

    default_title = "Advent Drops"
    default_description = "A musical advent calendar: one song a day until the big drop."

    @app.api_route("/{path:path}", methods=ALL_METHODS, include_in_schema=False)
    async def _public(request: Request, path: str) -> Response:
        if request.method not in {"GET", "HEAD"}:
            return not_found_response()
        url_path = f"/{path}"
        file = frontend.public_files.get(path)
        if file is not None:
            return FileResponse(file)
        if not any(route.fullmatch(url_path) for route in SPA_ROUTES):
            return not_found_response()
        title, description = default_title, default_description
        manifest_slug = None
        match = CALENDAR_ROUTE.fullmatch(url_path)
        if match:
            found = await og_lookup(request, match["slug"])
            if found:
                title, description = found
                manifest_slug = match["slug"]
        return HTMLResponse(
            frontend.render_public(settings, url_path, title, description, manifest_slug)
        )
