import re
from typing import Any

from app.resolver.safe_http import SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list, dig, meta_tags, next_data
from app.resolver.types import Candidate

EMBED = "https://open.spotify.com/embed/track/{id}"
PAGE = "https://open.spotify.com/track/{id}"
# An artist's embed player lists its ten most played tracks.
ARTIST_EMBED = "https://open.spotify.com/embed/artist/{id}"
_DESCRIPTION_SEPARATOR = f" {chr(0xB7)} "
_SPOTIFY_ID = re.compile(r"[0-9A-Za-z]{22}")
_TRACK_URI = re.compile(r"spotify:track:([0-9A-Za-z]{22})")


def _from_embed(track_id: str, entity: dict[str, Any]) -> Candidate | None:
    names = [
        str(name)
        for artist in as_list(entity.get("artists"))
        if (name := as_dict(artist).get("name"))
    ]
    title = entity.get("name") or entity.get("title")
    if not title or not names:
        return None
    images = [as_dict(image) for image in as_list(dig(entity, "visualIdentity", "image"))]
    biggest = max(images, key=lambda image: image.get("maxWidth") or 0, default={})
    duration = entity.get("duration")
    return Candidate(
        platform="spotify",
        id=track_id,
        url=PAGE.format(id=track_id),
        title=str(title),
        artist=", ".join(names),
        duration_ms=duration if isinstance(duration, int) else None,
        artwork_url=biggest.get("url"),
    )


def _from_page(track_id: str, html: str) -> Candidate | None:
    tags = meta_tags(html)
    description = tags.get("og:description", "")
    title = tags.get("og:title")
    if not title or _DESCRIPTION_SEPARATOR not in description:
        return None
    seconds = tags.get("music:duration", "")
    return Candidate(
        platform="spotify",
        id=track_id,
        url=PAGE.format(id=track_id),
        title=title,
        artist=description.split(_DESCRIPTION_SEPARATOR, 1)[0],
        duration_ms=int(seconds) * 1000 if seconds.isdigit() else None,
        artwork_url=tags.get("og:image"),
    )


async def track(http: SafeHttp, track_id: str) -> Candidate | None:
    entity = dig(next_data(await http.get_text(EMBED.format(id=track_id))), "props", "pageProps")
    entity = dig(entity, "state", "data", "entity")
    if isinstance(entity, dict) and (found := _from_embed(track_id, entity)):
        return found
    return _from_page(track_id, await http.get_text(PAGE.format(id=track_id)))


def _listed(row: dict[str, Any]) -> Candidate | None:
    """One row of an embed player's track list: the id, title, artists and length it shows."""
    uri, title, artists = row.get("uri"), row.get("title"), row.get("subtitle")
    match = _TRACK_URI.fullmatch(uri) if isinstance(uri, str) else None
    # Spotify puts no-break spaces between the artists' names.
    names = " ".join(artists.split()) if isinstance(artists, str) else ""
    if match is None or not isinstance(title, str) or not title or not names:
        return None
    duration = row.get("duration")
    return Candidate(
        platform="spotify",
        id=match[1],
        url=PAGE.format(id=match[1]),
        title=title,
        artist=names,
        duration_ms=duration if isinstance(duration, int) else None,
    )


async def top_tracks(http: SafeHttp, artist_id: str) -> list[Candidate]:
    """An artist's ten most played tracks, as its embed player lists them."""
    if not _SPOTIFY_ID.fullmatch(artist_id):
        return []
    data = next_data(await http.get_text(ARTIST_EMBED.format(id=artist_id)))
    rows = as_list(dig(data, "props", "pageProps", "state", "data", "entity", "trackList"))
    return [found for row in rows if (found := _listed(as_dict(row)))]
