import asyncio
import logging
from collections.abc import Awaitable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta
from typing import Any, Literal, Protocol
from urllib.parse import urlsplit

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LookupUsage, ResolveCache, utcnow
from app.resolver import links as link_builders
from app.resolver.learned import with_learned_links
from app.resolver.match import best_match, search_title
from app.resolver.parse import UnsupportedUrl, parse_music_url
from app.resolver.safe_http import BlockedRequest, SafeHttp
from app.resolver.sources import (
    deezer,
    itunes,
    listenbrainz,
    musicbrainz,
    oembed,
    page_meta,
    songlink_page,
    spotify_meta,
)
from app.resolver.sources.spotify_api import SpotifyApi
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
# Links cached before the resolver last improved are looked up again (Spotify through the
# artist's page, or a featured artist's when the main artist's ten lack the song).
RESOLVER_CHANGED_AT = datetime(2026, 12, 3, 22, 0, tzinfo=UTC)
# Spotify ids checked against their embed page per song, at most.
SPOTIFY_CANDIDATES = 3
# Spotify artists whose top tracks are looked through per credited artist, at most.
SPOTIFY_ARTISTS = 2
# Credited artists followed to Spotify per song, at most: the main one and two featured.
SPOTIFY_LEADS = 3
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


@dataclass(frozen=True)
class ArtistLead:
    """The artist behind a song as a catalog names them, where the search for their Spotify
    page starts: the Deezer artist when there is one, the name always."""

    name: str
    deezer_id: str | None = None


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
        spotify_api: SpotifyApi | None = None,
    ) -> None:
        self.http = http
        self.youtube_music = youtube_music
        self.country = itunes_country
        self.songlink_enabled = songlink_enabled
        self.spotify_api = spotify_api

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
        # A music video often runs longer than its song (an intro, an outro).
        video = ref.platform in {"youtube", "youtube_music"} and video_kind != ART_TRACK
        tolerance = VIDEO_TOLERANCE_MS if video else SONG_TOLERANCE_MS
        searches: dict[Platform, Awaitable[tuple[Link, Candidate | None] | None]] = {}
        if ref.platform != "deezer":
            searches["deezer"] = self._find_deezer(query, title, artist, duration, tolerance)
        if ref.platform != "apple_music":
            searches["apple_music"] = self._find(
                itunes.search(self.http, query, artist, self.country),
                title,
                artist,
                duration,
                tolerance,
            )
        if ref.platform != "youtube_music":
            searches["youtube_music"] = self._find(
                self.youtube_music.search(query, artist, "songs"),
                title,
                artist,
                duration,
                tolerance,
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
        exact: dict[Platform, Candidate] = {}
        for platform, result in zip(searches, results, strict=True):
            if result is None:
                continue
            link, candidate = result
            links.setdefault(platform, link)
            if candidate is not None:
                if link.badge == "exact":
                    exact[platform] = candidate
                isrc = isrc or candidate.isrc
                artwork = artwork or safe_artwork(candidate.artwork_url)

        if ref.platform != "spotify":
            anchor, spotify_tolerance = _spotify_anchor(ref, source, video, exact)
            leads = _artist_leads(ref, source, exact)
            spotify = await _quietly(
                "spotify", self._find_spotify(anchor, spotify_tolerance, leads)
            )
            if spotify is not None:
                links.setdefault("spotify", spotify[0])
                artwork = artwork or safe_artwork(spotify[1].artwork_url)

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

    async def _find_spotify(
        self, anchor: Candidate, tolerance_ms: int, leads: list[ArtistLead]
    ) -> tuple[Link, Candidate] | None:
        """Spotify's own search when the site has a key for it. Then ListenBrainz's mapping, and
        for a song too new for it, the artist's public Spotify page."""
        if self.spotify_api is not None:
            found = await _quietly("spotify api", self._find_spotify_api(anchor, tolerance_ms))
            if found is not None:
                return found
        found = await _quietly("listenbrainz", self._find_spotify_mapped(anchor, tolerance_ms))
        if found is None and leads:
            found = await _quietly(
                "spotify artist", self._find_spotify_by_artist(anchor, leads, tolerance_ms)
            )
        return found

    async def _find_spotify_api(
        self, anchor: Candidate, tolerance_ms: int
    ) -> tuple[Link, Candidate] | None:
        """By ISRC first, which names the very recording; by artist and title otherwise."""
        api = self.spotify_api
        if api is None:
            return None
        match = None
        if anchor.isrc:
            found = await api.by_isrc(self.http, anchor.isrc, self.country)
            match = best_match(anchor.title, anchor.artist, anchor.duration_ms, found, tolerance_ms)
        if match is None:
            title = search_title(anchor.title)
            found = await api.search(self.http, title, anchor.artist, self.country)
            match = best_match(anchor.title, anchor.artist, anchor.duration_ms, found, tolerance_ms)
        if match is None:
            return None
        candidate, badge = match
        return Link(candidate.url, badge, "spotify api", candidate.id), candidate

    async def _find_spotify_mapped(
        self, anchor: Candidate, tolerance_ms: int
    ) -> tuple[Link, Candidate] | None:
        """No keyless Spotify search: ListenBrainz names the tracks, their embed page vets them."""
        title = search_title(anchor.title)
        ids = await listenbrainz.spotify_ids(self.http, anchor.artist, title, anchor.album or "")
        if not ids and anchor.album:
            ids = await listenbrainz.spotify_ids(self.http, anchor.artist, title)
        checked: list[Candidate] = []
        for track_id in ids[:SPOTIFY_CANDIDATES]:
            found = await _quietly("spotify", spotify_meta.track(self.http, track_id))
            if found is None:
                continue
            checked.append(found)
            one = best_match(anchor.title, anchor.artist, anchor.duration_ms, [found], tolerance_ms)
            if one is not None and one[1] == "exact":
                break
        match = best_match(anchor.title, anchor.artist, anchor.duration_ms, checked, tolerance_ms)
        if match is None:
            return None
        candidate, badge = match
        return Link(candidate.url, badge, "listenbrainz", candidate.id), candidate

    async def _find_spotify_by_artist(
        self, anchor: Candidate, leads: list[ArtistLead], tolerance_ms: int
    ) -> tuple[Link, Candidate] | None:
        """MusicBrainz leads to the same artist on Spotify, by their Deezer page or else by their
        exact name. The artist's public player lists their ten most played tracks, where a small
        artist's new single shows up; the song must be there, so a namesake finds nothing. A song
        missing from the main artist's ten may be among a featured artist's."""
        title, artist, duration = anchor.title, anchor.artist, anchor.duration_ms
        for lead in leads:
            found = musicbrainz.spotify_artists(self.http, lead.name, lead.deezer_id)
            for artist_id in (await _quietly("musicbrainz", found) or [])[:SPOTIFY_ARTISTS]:
                tracks = await _quietly("spotify", spotify_meta.top_tracks(self.http, artist_id))
                match = best_match(title, artist, duration, tracks or [], tolerance_ms)
                if match is not None:
                    candidate, badge = match
                    return Link(candidate.url, badge, "spotify artist", candidate.id), candidate
        return None

    async def _find_deezer(
        self, query: str, title: str, artist: str, duration: int | None, tolerance_ms: int
    ) -> tuple[Link, Candidate] | None:
        found = await self._find(
            deezer.search(self.http, query, artist), title, artist, duration, tolerance_ms
        )
        if found is None:
            return None
        link, candidate = found
        detailed = await deezer.track(self.http, candidate.id)
        return link, detailed or candidate


def _spotify_anchor(
    ref: SourceRef, source: Candidate, video: bool, exact: dict[Platform, Candidate]
) -> tuple[Candidate, int]:
    """What to look up on Spotify: a catalog entry that matches exactly carries the album and the
    song's own length; a looser match may be another edit, so then the pasted link itself."""
    if ref.platform in {"deezer", "apple_music"}:
        return source, SONG_TOLERANCE_MS
    for platform in ("deezer", "apple_music"):
        if platform in exact:
            return exact[platform], SONG_TOLERANCE_MS
    return source, VIDEO_TOLERANCE_MS if video else SONG_TOLERANCE_MS


def _artist_leads(
    ref: SourceRef, source: Candidate, exact: dict[Platform, Candidate]
) -> list[ArtistLead]:
    """The artists credited on the song: the main one, then those Deezer lists as featured. Only
    from the pasted Deezer or Apple Music link, or an exact match there: a looser match may be
    another artist. Deezer names the main artist alone, so it comes first."""
    deezer = source if ref.platform == "deezer" else exact.get("deezer")
    apple = source if ref.platform == "apple_music" else exact.get("apple_music")
    found = deezer or apple
    if found is None or not found.artist.strip():
        return []
    leads = [ArtistLead(found.artist, deezer.artist_id if deezer is not None else None)]
    if deezer is not None:
        leads += [ArtistLead(name, artist_id) for name, artist_id in deezer.featured]
    return leads[:SPOTIFY_LEADS]


def upgraded_links(
    stored: dict[str, Any], fresh: dict[str, Any]
) -> tuple[dict[str, Any], list[str]]:
    """Fresh links replace stored search links only: links found or pasted by hand stay."""
    links = dict(stored)
    found: list[str] = []
    for platform, link in fresh.items():
        was_search = (stored.get(platform) or {}).get("badge") == "search"
        if was_search and isinstance(link, dict) and link.get("badge") in {"exact", "matched"}:
            links[platform] = link
            found.append(platform)
    return links, found


async def store_resolved(db: AsyncSession, key: str, payload: dict[str, Any]) -> None:
    await db.execute(
        insert(ResolveCache)
        .values(key=key, payload=payload, fetched_at=utcnow())
        .on_conflict_do_update(
            index_elements=[ResolveCache.key],
            set_={"payload": payload, "fetched_at": utcnow()},
        )
    )


async def _quietly[T](label: str, call: Awaitable[T]) -> T | None:
    # The free endpoints (and ytmusicapi above all) can break without notice; a failure
    # here must only cost that platform its exact link, so it is logged and reported as None.
    try:
        return await call
    except Exception as exc:
        # The HTTP status a service answered, when there is one (403, 503...): never the body.
        status = getattr(exc, "status", None)
        logger.warning(
            "resolver source failed source=%s error=%s status=%s",
            label,
            type(exc).__name__,
            status if isinstance(status, int) else "-",
        )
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
    """Cached by (platform, id); only cache misses count against the creator's daily quota.
    Links creators pasted and that proved to be the song fill its search links."""
    ref = await resolver.source_ref(raw_url)
    cached = await db.get(ResolveCache, ref.cache_key)
    fresh_since = max(utcnow() - CACHE_LIFETIME, RESOLVER_CHANGED_AT)
    if cached is not None and cached.fetched_at > fresh_since:
        return await with_learned_links(db, cached.payload)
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
    await store_resolved(db, ref.cache_key, payload)
    await db.commit()
    return await with_learned_links(db, payload)
