import asyncio
import ipaddress
import json
import math
import socket
import time
from collections import defaultdict
from collections.abc import AsyncIterator, Awaitable, Callable
from contextlib import asynccontextmanager
from dataclasses import dataclass
from typing import Any
from urllib.parse import urljoin, urlsplit

import httpx

from app.resolver.parse import SHORT_LINK_HOSTS

ALLOWED_HOSTS = frozenset(
    {
        "api.deezer.com",
        "itunes.apple.com",
        "open.spotify.com",
        "www.youtube.com",
        "soundcloud.com",
        "tidal.com",
        "song.link",
        "labs.api.listenbrainz.org",
        "musicbrainz.org",
        "accounts.spotify.com",
        "api.spotify.com",
        *SHORT_LINK_HOSTS,
    }
)
MIN_INTERVAL_SECONDS = {
    "itunes.apple.com": 3.0,
    "api.deezer.com": 0.12,
    "song.link": 2.0,
    "labs.api.listenbrainz.org": 1.0,
    # MusicBrainz allows one request a second per address.
    "musicbrainz.org": 1.1,
    "api.spotify.com": 0.2,
    "music.youtube.com": 0.5,
}
DEFAULT_INTERVAL_SECONDS = 0.5
TIMEOUT = httpx.Timeout(5.0)
MAX_REDIRECTS = 3
MAX_BYTES = 3 * 1024 * 1024
USER_AGENT = "Mozilla/5.0 (compatible; AdventDropsBot/1.0)"

type Resolve = Callable[[str], Awaitable[list[str]]]


class BlockedRequest(Exception):
    def __init__(self, message: str, status: int | None = None) -> None:
        super().__init__(message)
        self.status = status


async def system_resolve(host: str) -> list[str]:
    infos = await asyncio.get_running_loop().getaddrinfo(host, 443, type=socket.SOCK_STREAM)
    return [str(info[4][0]).split("%", 1)[0] for info in infos]


class Throttle:
    """Spaces out the start of requests to each host; the free endpoints ban fast clients."""

    def __init__(self) -> None:
        self._locks: defaultdict[str, asyncio.Lock] = defaultdict(asyncio.Lock)
        self._last: dict[str, float] = {}

    @asynccontextmanager
    async def slot(self, host: str) -> AsyncIterator[None]:
        interval = MIN_INTERVAL_SECONDS.get(host, DEFAULT_INTERVAL_SECONDS)
        async with self._locks[host]:
            wait = self._last.get(host, -math.inf) + interval - time.monotonic()
            if wait > 0:
                await asyncio.sleep(wait)
            self._last[host] = time.monotonic()
        yield


@dataclass(frozen=True)
class Fetched:
    status: int
    url: str
    body: bytes

    def json(self) -> Any:
        return json.loads(self.body)

    def text(self) -> str:
        return self.body.decode("utf-8", errors="replace")


class SafeHttp:
    """Outbound HTTP for the resolver: fixed hosts, https only, public IPs only, small bodies."""

    def __init__(
        self,
        client: httpx.AsyncClient,
        throttle: Throttle | None = None,
        resolve: Resolve = system_resolve,
    ) -> None:
        self.client = client
        self.throttle = throttle or Throttle()
        self.resolve = resolve

    async def _check(self, url: str) -> str:
        parts = urlsplit(url)
        host = (parts.hostname or "").lower()
        if (
            parts.scheme != "https"
            or host not in ALLOWED_HOSTS
            or parts.port not in (None, 443)
            or parts.username
            or parts.password
        ):
            raise BlockedRequest(f"refused destination {host or '?'}")
        for address in await self.resolve(host):
            if not ipaddress.ip_address(address).is_global:
                raise BlockedRequest(f"{host} resolves to a non-public address")
        return host

    async def _fetch_once(
        self,
        url: str,
        *,
        method: str = "GET",
        headers: dict[str, str] | None = None,
        form: dict[str, str] | None = None,
    ) -> tuple[int, str | None, bytes]:
        host = await self._check(url)
        async with self.throttle.slot(host):
            pass
        async with self.client.stream(
            method,
            url,
            follow_redirects=False,
            timeout=TIMEOUT,
            headers={"User-Agent": USER_AGENT, **(headers or {})},
            data=form,
        ) as response:
            if response.is_redirect:
                return response.status_code, response.headers.get("location"), b""
            body = bytearray()
            async for chunk in response.aiter_bytes():
                body.extend(chunk)
                if len(body) > MAX_BYTES:
                    raise BlockedRequest(f"response from {host} is too large")
            return response.status_code, None, bytes(body)

    async def get(
        self, url: str, params: dict[str, Any] | None = None, headers: dict[str, str] | None = None
    ) -> Fetched:
        current = str(httpx.URL(url, params=params)) if params else url
        for _ in range(MAX_REDIRECTS + 1):
            status, location, body = await self._fetch_once(current, headers=headers)
            if location is None:
                if status >= 400:
                    raise BlockedRequest(f"{urlsplit(current).hostname} answered {status}", status)
                return Fetched(status, current, body)
            if headers:
                # Credentials go to the one address they were meant for, never down a redirect.
                raise BlockedRequest("an authenticated request was redirected")
            current = urljoin(current, location)
        raise BlockedRequest("too many redirects")

    async def get_json(
        self, url: str, params: dict[str, Any] | None = None, headers: dict[str, str] | None = None
    ) -> Any:
        return (await self.get(url, params, headers)).json()

    async def post_form(
        self, url: str, form: dict[str, str], headers: dict[str, str] | None = None
    ) -> Fetched:
        """One form POST, redirects refused: only for token endpoints."""
        status, location, body = await self._fetch_once(
            url, method="POST", headers=headers, form=form
        )
        if location is not None or status >= 400:
            raise BlockedRequest(f"{urlsplit(url).hostname} answered {status}", status)
        return Fetched(status, url, body)

    async def get_text(self, url: str, params: dict[str, Any] | None = None) -> str:
        return (await self.get(url, params)).text()

    async def follow_short_link(self, url: str) -> str:
        """Returns where a short link points without fetching the destination itself."""
        current = url
        for _ in range(MAX_REDIRECTS):
            _, location, _ = await self._fetch_once(current)
            if location is None:
                raise BlockedRequest("the short link does not redirect")
            current = urljoin(current, location)
            if (urlsplit(current).hostname or "") not in SHORT_LINK_HOSTS:
                return current
        raise BlockedRequest("too many redirects")
