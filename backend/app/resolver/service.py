import asyncio
import logging
from collections.abc import Awaitable
from datetime import timedelta
from typing import Any, Literal, Protocol
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LookupUsage, ResolveCache, utcnow
from app.resolver import links as link_builders
from app.resolver.match import best_match, search_title
from app.resolver.parse import UnsupportedUrl, parse_music_url
from app.resolver.safe_http import BlockedRequest, SafeHttp
from app.resolver.sources import deezer, itunes, oembed, page_meta, songlink_page, spotify_meta
from app.resolver.sources.ytmusic import ART_TRACK
from app.resolver.types import (
    PLATFORMS,
    Candidate,
    Link,
    Platform,
    Resolved,
    ShortLink,
    SourceRef,
)

logger = logging.getLogger("app.resolver")

SONG_TOLERANCE_MS = 3000
VIDEO_TOLERANCE_MS = 20000
CACHE_LIFETIME = timedelta(days=30)
MAX_SHORT_LINK_HOPS = 2
ARTWORK_HOSTS = (
    ".scdn.co",
    ".spotifycdn.com",
    ".dzcdn.net",
    ".mzstatic.com",
    ".ytimg.com",
    ".googleusercontent.com",
    ".ggpht.com",
    ".sndcdn.com",
    "resources.tidal.com",
)


class VideoCatalog(Protocol):
    async def song(self, video_id: str) -> tuple[Candidate, str] | None: ...

    async def search(
        self, title: str, artist: str, kind: Literal["songs", "videos"]
    ) -> list[Candidate]: ...


class ResolveError(Exception):
    def __init__(self, code: str) -> None:
        super().__init__(code)
        self.code = code


def safe_artwork(url: str | None) -> str | None:
    """Only cover art from the CDNs the page's CSP allows."""
    if not url:
        return None
    parts = urlsplit(url)
    host = parts.hostname or ""
    if parts.scheme != "https" or not any(
        host == suffix.lstrip(".") or host.endswith(suffix) for suffix in ARTWORK_HOSTS
    ):
        return None
    return url


class Resolver:
    def __init__(
        self,
        http: SafeHttp,
        youtube_music: VideoCatalog,
        *,
        itunes_country: str,
        songlink_enabled: bool = False,
    ) -> None:
        self.http = http
        self.youtube_music = youtube_music
        self.country = itunes_country
        self.songlink_enabled = songlink_enabled

    async def source_ref(self, raw_url: str) -> SourceRef:
        try:
            parsed = parse_music_url(raw_url, self.country)
            for _ in range(MAX_SHORT_LINK_HOPS):
                if not isinstance(parsed, ShortLink):
                    break
                target = await self.http.follow_short_link(parsed.url)
                parsed = parse_music_url(target, self.country)
        except UnsupportedUrl as exc:
            raise ResolveError(exc.reason) from exc
        except (BlockedRequest, OSError) as exc:
            raise ResolveError("not_found") from exc
        if isinstance(parsed, ShortLink):
            raise ResolveError("not_found")
        return parsed

    async def identify(self, ref: SourceRef) -> tuple[Candidate, str]:
        """The pasted track itself, plus the YouTube video type when there is one."""
        match ref.platform:
            case "deezer":
                found, kind = await deezer.track(self.http, ref.id), ""
            case "apple_music":
                found, kind = (
                    await itunes.lookup(self.http, ref.id, ref.country or self.country),
                    "",
                )
            case "spotify":
                found, kind = await spotify_meta.track(self.http, ref.id), ""
            case "youtube" | "youtube_music":
                song = await _quietly("youtube_music", self.youtube_music.song(ref.id))
                if song is not None:
                    found, kind = song
                else:
                    found, kind = await oembed.youtube(self.http, ref.id), ""
            case "soundcloud":
                found, kind = await oembed.soundcloud(self.http, ref.id), ""
            case "tidal":
                found, kind = await page_meta.tidal(self.http, ref.id), ""
            case _:
                found, kind = None, ""
        if found is None:
            raise ResolveError("not_found")
        return found, kind

    async def resolve_url(self, raw_url: str) -> Resolved:
        return await self.resolve(await self.source_ref(raw_url))

    async def resolve(self, ref: SourceRef) -> Resolved:
        try:
            source, video_kind = await self.identify(ref)
        except (BlockedRequest, OSError, ValueError) as exc:
            raise ResolveError("not_found") from exc
        title, artist, duration = source.title, source.artist, source.duration_ms
        links: dict[Platform, Link] = {ref.platform: Link(ref.url, "exact", "source", ref.id)}
        isrc = source.isrc
        artwork = safe_artwork(source.artwork_url)

        query = search_title(title)
        searches: dict[Platform, Awaitable[tuple[Link, Candidate | None] | None]] = {}
        if ref.platform != "deezer":
            searches["deezer"] = self._find_deezer(query, title, artist, duration)
        if ref.platform != "apple_music":
            searches["apple_music"] = self._find(
                itunes.search(self.http, query, artist, self.country), title, artist, duration
            )
        if ref.platform != "youtube_music":
            searches["youtube_music"] = self._find(
                self.youtube_music.search(query, artist, "songs"), title, artist, duration
            )
        if ref.platform != "youtube" or video_kind == ART_TRACK:
            searches["youtube"] = self._find(
                self.youtube_music.search(query, artist, "videos"),
                title,
                artist,
                duration,
                VIDEO_TOLERANCE_MS,
            )
        results = await asyncio.gather(
            *(_quietly(platform, search) for platform, search in searches.items())
        )
        for platform, result in zip(searches, results, strict=True):
            if result is None:
                continue
            link, candidate = result
            links.setdefault(platform, link)
            if candidate is not None:
                isrc = isrc or candidate.isrc
                artwork = artwork or safe_artwork(candidate.artwork_url)

        if ref.platform in {"youtube", "youtube_music"}:
            twin: Platform = "youtube_music" if ref.platform == "youtube" else "youtube"
            twin_url = (
                f"https://music.youtube.com/watch?v={ref.id}"
                if twin == "youtube_music"
                else f"https://www.youtube.com/watch?v={ref.id}"
            )
            links.setdefault(twin, Link(twin_url, "exact", "same video", ref.id))

        if self.songlink_enabled:
            found = await _quietly("song.link", songlink_page.links(self.http, ref, self.country))
            for platform, (url, item_id) in (found or {}).items():
                links.setdefault(platform, Link(url, "exact", "song.link", item_id))

        for platform in PLATFORMS:
            links.setdefault(
                platform,
                Link(
                    link_builders.search_link(platform, title, artist, self.country),
                    "search",
                    "search",
                ),
            )
        return Resolved(ref, title, artist, duration, artwork, isrc, links)

    async def _find(
        self,
        search: Awaitable[list[Candidate]],
        title: str,
        artist: str,
        duration: int | None,
        tolerance_ms: int = SONG_TOLERANCE_MS,
    ) -> tuple[Link, Candidate] | None:
        match = best_match(title, artist, duration, await search, tolerance_ms)
        if match is None:
            return None
        candidate, badge = match
        return Link(candidate.url, badge, "name match", candidate.id), candidate

    async def _find_deezer(
        self, query: str, title: str, artist: str, duration: int | None
    ) -> tuple[Link, Candidate] | None:
        found = await self._find(deezer.search(self.http, query, artist), title, artist, duration)
        if found is None:
            return None
        link, candidate = found
        detailed = await deezer.track(self.http, candidate.id)
        return link, detailed or candidate


async def _quietly[T](label: str, call: Awaitable[T]) -> T | None:
    # The free endpoints (and ytmusicapi above all) can break without notice; a failure
    # here must only cost that platform its exact link, so it is logged and reported as None.
    try:
        return await call
    except Exception as exc:
        logger.warning("resolver source failed source=%s error=%s", label, type(exc).__name__)
        return None


async def lookups_today(db: AsyncSession, session_id: int) -> int:
    used = await db.scalar(
        select(LookupUsage.count).where(
            LookupUsage.session_id == session_id, LookupUsage.day == utcnow().date()
        )
    )
    return used or 0


async def resolve_for_creator(
    db: AsyncSession, resolver: Resolver, raw_url: str, session_id: int, daily_quota: int
) -> dict[str, Any]:
    """Cached by (platform, id); only cache misses count against the creator's daily quota."""
    ref = await resolver.source_ref(raw_url)
    cached = await db.get(ResolveCache, ref.cache_key)
    if cached is not None and cached.fetched_at > utcnow() - CACHE_LIFETIME:
        return cached.payload
    if await lookups_today(db, session_id) >= daily_quota:
        raise ResolveError("quota")
    await db.execute(
        insert(LookupUsage)
        .values(session_id=session_id, day=utcnow().date(), count=1)
        .on_conflict_do_update(
            index_elements=[LookupUsage.session_id, LookupUsage.day],
            set_={"count": LookupUsage.count + 1},
        )
    )
    await db.commit()
    payload = (await resolver.resolve(ref)).to_payload()
    await db.execute(
        insert(ResolveCache)
        .values(key=ref.cache_key, payload=payload, fetched_at=utcnow())
        .on_conflict_do_update(
            index_elements=[ResolveCache.key],
            set_={"payload": payload, "fetched_at": utcnow()},
        )
    )
    await db.commit()
    return payload
