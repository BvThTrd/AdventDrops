import logging
from datetime import date
from pathlib import Path

import pytest
from asgi_lifespan import LifespanManager
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.errors import NOT_FOUND_HTML
from app.logging_setup import RedactFilter
from app.main import create_app
from app.models import Calendar
from tests.conftest import ADMIN_PATH, BASE_URL, create_schema, make_settings


async def test_healthz_and_security_headers(client: AsyncClient) -> None:
    response = await client.get("/healthz")
    assert response.status_code == 200
    assert response.json() == {"ok": True}
    headers = response.headers
    assert "frame-ancestors 'none'" in headers["content-security-policy"]
    assert headers["x-content-type-options"] == "nosniff"
    assert headers["x-robots-tag"] == "noindex, nofollow"
    assert headers["x-request-id"]
    assert "server" not in headers


@pytest.mark.parametrize(
    ("method", "path"),
    [
        ("GET", "/nope"),
        ("GET", "/api/nope"),
        ("GET", "/admin"),
        ("GET", "/docs"),
        ("GET", "/openapi.json"),
        ("GET", "/redoc"),
        ("GET", "/test-admin-path-0123456789abcdeX/"),
        ("GET", f"/{ADMIN_PATH}x/"),
        ("POST", "/whatever"),
        ("PUT", "/"),
        ("GET", "/c/short"),
        ("GET", "/assets/missing.js"),
    ],
)
async def test_unknown_urls_return_the_same_404(
    client: AsyncClient, method: str, path: str
) -> None:
    response = await client.request(method, path)
    assert response.status_code == 404
    assert response.content == NOT_FOUND_HTML


async def test_admin_path_serves_admin_page_without_referrer(client: AsyncClient) -> None:
    redirect = await client.get(f"/{ADMIN_PATH}")
    assert redirect.status_code == 308
    page = await client.get(f"/{ADMIN_PATH}/")
    assert page.status_code == 200
    assert page.headers["referrer-policy"] == "no-referrer"
    assert page.headers["cache-control"] == "no-store"
    assert "frame-src 'none'" in page.headers["content-security-policy"]


@pytest.mark.parametrize(
    "path", ["/", "/join", "/edit", "/my", "/new", "/privacy", "/studio/3", "/studio/3/preview"]
)
async def test_spa_routes_serve_the_public_page(client: AsyncClient, path: str) -> None:
    response = await client.get(path)
    assert response.status_code == 200
    assert response.headers["content-type"].startswith("text/html")
    assert 'property="og:title" content="Advent Drops"' in response.text


async def test_join_and_edit_pages_send_no_referrer(client: AsyncClient) -> None:
    assert (await client.get("/join")).headers["referrer-policy"] == "no-referrer"
    assert (await client.get("/edit")).headers["referrer-policy"] == "no-referrer"
    assert (await client.get("/")).headers["referrer-policy"] == "strict-origin"


async def test_calendar_page_gets_escaped_open_graph_tags(
    client: AsyncClient, db: AsyncSession
) -> None:
    db.add(
        Calendar(
            slug="AbCdEfGh1234",
            title='Noel "drops" <script>alert(1)</script>',
            from_name="Kiki & co",
            start_date=date(2026, 12, 1),
            day_count=24,
            status="published",
        )
    )
    await db.commit()
    response = await client.get("/c/AbCdEfGh1234")
    assert response.status_code == 200
    assert "<script>alert(1)</script>" not in response.text
    assert "&lt;script&gt;alert(1)&lt;/script&gt;" in response.text
    assert "A musical advent calendar from Kiki &amp; co" in response.text
    assert 'content="https://testserver/c/AbCdEfGh1234"' in response.text


async def test_draft_calendar_page_keeps_generic_tags(
    client: AsyncClient, db: AsyncSession
) -> None:
    db.add(
        Calendar(
            slug="Draft0000001",
            title="Secret draft",
            from_name="Someone",
            start_date=date(2026, 12, 1),
            day_count=24,
        )
    )
    await db.commit()
    response = await client.get("/c/Draft0000001")
    assert "Secret draft" not in response.text


async def test_unhandled_error_returns_generic_json(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    create_schema(settings)
    app: FastAPI = create_app(settings)

    @app.get("/api/boom")
    async def boom() -> None:
        raise RuntimeError("secret internal detail")

    app.router.routes.insert(0, app.router.routes.pop())
    async with LifespanManager(app):
        transport = ASGITransport(app=app, raise_app_exceptions=False)
        async with AsyncClient(transport=transport, base_url=BASE_URL) as http:
            response = await http.get("/api/boom")
    assert response.status_code == 500
    body = response.json()
    assert body["error"] == "internal_error"
    assert body["request_id"] == response.headers["x-request-id"]
    assert "frame-ancestors 'none'" in response.headers["content-security-policy"]
    assert "secret internal detail" not in response.text
    assert "Traceback" not in response.text


def test_redact_filter_hides_admin_path() -> None:
    record = logging.LogRecord(
        "uvicorn.access", logging.INFO, __file__, 1, "%s %s", ("GET", f"/{ADMIN_PATH}/api/me"), None
    )
    assert RedactFilter(ADMIN_PATH).filter(record)
    assert record.getMessage() == "GET /<admin>/api/me"
