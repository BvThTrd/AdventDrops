import asyncio
import base64
import logging
import re
import time
from typing import Any

from app.resolver.safe_http import BlockedRequest, SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list
from app.resolver.types import Candidate

logger = logging.getLogger("app.resolver")

# Where the app trades its client id and secret for an hour-long access token.
ACCOUNTS = "https://accounts.spotify.com/api/token"
SEARCH = "https://api.spotify.com/v1/search"
TRACK_PAGE = "https://open.spotify.com/track/{id}"
# A token lives about an hour; it is renewed a minute early.
TOKEN_MARGIN_SECONDS = 60
# A refused key (a wrong secret, or an app Spotify blocks because its owner has no Premium) rests
# for an hour: lookups skip Spotify's search instead of failing on it one by one.
REFUSED_REST_SECONDS = 3600
_TRACK_ID = re.compile(r"[0-9A-Za-z]{22}")


class KeyRefused(Exception):
    def __init__(self, status: int) -> None:
        super().__init__(f"Spotify refused the key (HTTP {status})")
        self.status = status


class SpotifyApi:
    """Spotify's official search, with a developer app's client credentials (optional: Spotify
    only serves an app whose owner has Premium)."""

    def __init__(self, client_id: str, client_secret: str) -> None:
        self._basic = base64.b64encode(f"{client_id}:{client_secret}".encode()).decode("ascii")
        self._token: str | None = None
        self._expires_at = 0.0
        self._resting_until = 0.0
        self._lock = asyncio.Lock()

    async def _bearer(self, http: SafeHttp, *, renew: bool = False) -> str:
        async with self._lock:
            if renew or self._token is None or time.monotonic() >= self._expires_at:
                try:
                    fetched = await http.post_form(
                        ACCOUNTS,
                        {"grant_type": "client_credentials"},
                        headers={"Authorization": f"Basic {self._basic}"},
                    )
                except BlockedRequest as exc:
                    # 400 invalid_client: a wrong id or secret.
                    if exc.status in {400, 401, 403}:
                        raise KeyRefused(exc.status) from exc
                    raise
                answer = as_dict(fetched.json())
                token = answer.get("access_token")
                if not isinstance(token, str) or not token:
                    raise BlockedRequest("Spotify gave no access token")
                lifetime = answer.get("expires_in")
                seconds = lifetime if isinstance(lifetime, int) else 3600
                self._token = token
                self._expires_at = time.monotonic() + seconds - TOKEN_MARGIN_SECONDS
            return self._token

    async def _search(self, http: SafeHttp, query: str, market: str, limit: int) -> list[Candidate]:
        if time.monotonic() < self._resting_until:
            return []
        try:
            return await self._ask(http, query, market, limit)
        except KeyRefused as exc:
            if time.monotonic() >= self._resting_until:
                logger.warning(
                    "spotify key refused status=%s: Spotify's own search is skipped for an hour. "
                    "Spotify only serves an app whose owner has Premium; without Premium, remove "
                    "SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET from the settings.",
                    exc.status,
                )
            self._resting_until = time.monotonic() + REFUSED_REST_SECONDS
            return []

    async def _ask(self, http: SafeHttp, query: str, market: str, limit: int) -> list[Candidate]:
        params = {"q": query, "type": "track", "market": market.upper(), "limit": limit}
        for attempt in range(2):
            token = await self._bearer(http, renew=attempt > 0)
            try:
                data = await http.get_json(
                    SEARCH, params=params, headers={"Authorization": f"Bearer {token}"}
                )
            except BlockedRequest as exc:
                if exc.status == 401 and attempt == 0:
                    continue  # The token expired early: renew it once.
                # 403: "Active premium subscription required for the owner of the app".
                if exc.status in {401, 403}:
                    raise KeyRefused(exc.status) from exc
                raise
            items = as_list(as_dict(as_dict(data).get("tracks")).get("items"))
            return [found for item in items if (found := _candidate(as_dict(item)))]
        return []

    async def by_isrc(self, http: SafeHttp, isrc: str, market: str) -> list[Candidate]:
        return await self._search(http, f"isrc:{isrc}", market, 5)

    async def search(self, http: SafeHttp, title: str, artist: str, market: str) -> list[Candidate]:
        query = f'track:"{title.replace(chr(34), " ")}" artist:"{artist.replace(chr(34), " ")}"'
        return await self._search(http, query, market, 10)


def _candidate(item: dict[str, Any]) -> Candidate | None:
    track_id = item.get("id")
    title = item.get("name")
    names = [
        str(name)
        for artist in as_list(item.get("artists"))
        if (name := as_dict(artist).get("name"))
    ]
    if not isinstance(track_id, str) or not _TRACK_ID.fullmatch(track_id) or not title or not names:
        return None
    album = as_dict(item.get("album"))
    images = [as_dict(image) for image in as_list(album.get("images"))]
    biggest = max(images, key=lambda image: image.get("width") or 0, default={})
    duration = item.get("duration_ms")
    isrc = as_dict(item.get("external_ids")).get("isrc")
    return Candidate(
        platform="spotify",
        id=track_id,
        url=TRACK_PAGE.format(id=track_id),
        title=str(title),
        artist=", ".join(names),
        duration_ms=duration if isinstance(duration, int) else None,
        artwork_url=biggest.get("url") if isinstance(biggest.get("url"), str) else None,
        isrc=isrc if isinstance(isrc, str) else None,
        album=str(album["name"]) if album.get("name") else None,
    )
