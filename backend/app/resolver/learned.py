"""Links creators paste by hand, remembered for every calendar once they prove to be the song.

A creator who pastes the right Spotify link for a song the lookup missed fixes it for everyone.
The link is first checked against the song as the lookup found it (title, artist, and a length
within two seconds), never against the title or artist a creator may have edited. It is then
kept under the song's ISRC and its automatically found exact links, so the next lookup of the
same song, from any platform, gets it instead of a search link.
"""

import logging
from typing import TYPE_CHECKING, Any

from sqlalchemy import select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import LearnedLink, ResolveCache, Track, utcnow
from app.resolver.match import best_match
from app.resolver.parse import UnsupportedUrl, parse_music_url
from app.resolver.types import Candidate, Link, SourceRef

if TYPE_CHECKING:
    from app.resolver.service import Resolver

logger = logging.getLogger("app.resolver")

# best_match must call the pasted link "exact": same title and artist, a length within two
# seconds. This only bounds the comparison around it.
SAME_SONG_TOLERANCE_MS = 3000
MAX_KEY_LENGTH = 120
# Catalog entries a music video's song can also be checked against: their length is the song's.
REFERENCE_PLATFORMS = ("deezer", "apple_music")
# Links a creator typed: never a song's identity, since nothing checked them.
UNCHECKED_METHODS = frozenset({"manual"})


def song_keys(isrc: object, links: dict[str, Any]) -> list[str]:
    """What names a song across lookups: its ISRC and its exact links that were found or checked
    (a link pasted without a check never counts, so a wrong one leads nowhere)."""
    keys = [f"isrc:{isrc.strip().upper()}"] if isinstance(isrc, str) and isrc.strip() else []
    for platform, link in links.items():
        if not isinstance(link, dict) or link.get("badge") != "exact":
            continue
        item_id = link.get("id")
        if link.get("method") not in UNCHECKED_METHODS and isinstance(item_id, str) and item_id:
            keys.append(f"{platform}:{item_id}")
    return [key for key in dict.fromkeys(keys) if len(key) <= MAX_KEY_LENGTH]


async def with_learned_links(db: AsyncSession, payload: dict[str, Any]) -> dict[str, Any]:
    """The payload with remembered links in place of its search links. A copy: the cached
    payload stays as the lookup found it, so a later correction still applies."""
    links = payload.get("links")
    if not isinstance(links, dict):
        return payload
    wanted = [
        platform
        for platform, link in links.items()
        if isinstance(link, dict) and link.get("badge") == "search"
    ]
    keys = song_keys(payload.get("isrc"), links)
    if not wanted or not keys:
        return payload
    rows = (
        await db.scalars(
            select(LearnedLink)
            .where(LearnedLink.key.in_(keys), LearnedLink.platform.in_(wanted))
            .order_by(LearnedLink.learned_at)
        )
    ).all()
    if not rows:
        return payload
    learned = dict(links)
    for row in rows:  # Oldest first: the latest word on a platform wins.
        learned[row.platform] = Link(row.url, "exact", "learned", row.item_id).to_dict()
    return {**payload, "links": learned}


async def remember(
    db: AsyncSession, resolver: "Resolver", track: Track, platform: str, ref: SourceRef
) -> bool:
    """Keeps a link pasted on a track for every calendar once it proves to be the very song.
    Calendars already holding the song (same ISRC) with a search link there get it at once."""
    pasted = await _read(resolver, ref)
    if pasted is None or not await _same_song(db, resolver, track, pasted):
        return False
    others = {name: link for name, link in track.links.items() if name != platform}
    keys = song_keys(track.isrc, others)
    if not keys:
        return False
    now = utcnow()
    for key in keys:
        await db.execute(
            insert(LearnedLink)
            .values(key=key, platform=platform, url=ref.url, item_id=ref.id, learned_at=now)
            .on_conflict_do_update(
                index_elements=[LearnedLink.key, LearnedLink.platform],
                set_={"url": ref.url, "item_id": ref.id, "learned_at": now},
            )
        )
    if track.isrc:
        learned = Link(ref.url, "exact", "learned", ref.id).to_dict()
        same_song = await db.scalars(
            select(Track).where(Track.isrc == track.isrc, Track.id != track.id)
        )
        for other in same_song.all():
            current = other.links.get(platform)
            if isinstance(current, dict) and current.get("badge") == "search":
                other.links = {**other.links, platform: learned}
    await db.commit()
    # Counts only: the platform and the link come from the request, and stay out of the log.
    logger.info("pasted link learned keys=%s", len(keys))
    return True


async def _same_song(
    db: AsyncSession, resolver: "Resolver", track: Track, pasted: Candidate
) -> bool:
    """Whether the pasted link names the song as the lookup found it: by the track's own link
    first, then by its exact Deezer or Apple Music entry (a music video can run longer)."""
    for reference in await _references(resolver, track):
        found = await _as_found(db, resolver, reference)
        if found is None:
            continue
        match = best_match(
            found.title, found.artist, found.duration_ms, [pasted], SAME_SONG_TOLERANCE_MS
        )
        if match is not None and match[1] == "exact":
            return True
    return False


async def _references(resolver: "Resolver", track: Track) -> list[SourceRef]:
    references: list[SourceRef] = []
    try:
        references.append(await resolver.source_ref(track.source_url))
    except Exception as exc:
        logger.info("song source not read error=%s", type(exc).__name__)
    for platform in REFERENCE_PLATFORMS:
        link = track.links.get(platform)
        if not isinstance(link, dict) or platform == track.source_platform:
            continue
        if link.get("badge") != "exact" or link.get("method") in UNCHECKED_METHODS:
            continue
        try:
            parsed = parse_music_url(str(link.get("url") or ""), resolver.country)
        except UnsupportedUrl:
            continue
        if isinstance(parsed, SourceRef) and parsed.platform == platform:
            references.append(parsed)
    return references


async def _as_found(db: AsyncSession, resolver: "Resolver", ref: SourceRef) -> Candidate | None:
    """The song as a lookup of this link found it, from the cache when it is there."""
    cached = await db.get(ResolveCache, ref.cache_key)
    payload = cached.payload if cached is not None else {}
    title, artist = payload.get("title"), payload.get("artist")
    duration = payload.get("duration_ms")
    if isinstance(title, str) and title and isinstance(artist, str) and artist:
        return Candidate(
            platform=ref.platform,
            id=ref.id,
            url=ref.url,
            title=title,
            artist=artist,
            duration_ms=duration if isinstance(duration, int) else None,
        )
    return await _read(resolver, ref)


async def _read(resolver: "Resolver", ref: SourceRef) -> Candidate | None:
    try:
        found, _ = await resolver.identify(ref)
    except Exception as exc:
        logger.info("link not read error=%s", type(exc).__name__)
        return None
    return found
