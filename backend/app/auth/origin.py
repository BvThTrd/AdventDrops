import logging
from urllib.parse import urlsplit

from fastapi import Request

from app.errors import AppError

UNSAFE_METHODS = frozenset({"POST", "PUT", "PATCH", "DELETE"})
MAX_REPORTED = 16

logger = logging.getLogger("app.security")
reported: set[str] = set()


async def require_same_origin(request: Request) -> None:
    if request.method not in UNSAFE_METHODS:
        return
    expected: str = request.app.state.settings.public_base_url
    origin = request.headers.get("origin")
    if origin == expected:
        return
    if origin and _same_host(origin, expected):
        # The browser is on this site, just not at the address PUBLIC_BASE_URL names
        # (usually https behind a proxy while the setting says http). Still refused.
        _report(origin, expected)
        raise AppError(
            403,
            "wrong_base_url",
            "This site is set up for another address.",
            extra={"expected": expected},
        )
    raise AppError(403, "bad_origin", "Cross-site request refused.")


def _same_host(origin: str, expected: str) -> bool:
    try:
        return urlsplit(origin).hostname == urlsplit(expected).hostname
    except ValueError:
        return False


def _report(origin: str, expected: str) -> None:
    if origin in reported or len(reported) >= MAX_REPORTED:
        return
    reported.add(origin)
    logger.warning(
        "PUBLIC_BASE_URL is %s but the site is used at %s: requests from it are refused. "
        "Set PUBLIC_BASE_URL to the address in the browser and restart.",
        expected,
        origin,
    )
