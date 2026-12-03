import asyncio
import re
from typing import Any

from app.resolver.safe_http import BlockedRequest, SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list

# MusicBrainz (run by MetaBrainz, a non-profit) links each artist's pages across sites. It leads
# from the Deezer artist a catalog match names to the same artist on Spotify, without a key.
API = "https://musicbrainz.org/ws/2"
DEEZER_ARTIST = "https://www.deezer.com/artist/{id}"
# MusicBrainz answers 503 when it is busy: two more tries, after longer and longer pauses.
BUSY_PAUSES_SECONDS = (1.5, 3.0)
# Artists one Deezer page can belong to that are looked at, at most.
MAX_ARTISTS = 2
_MBID = re.compile(r"[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}")
_SPOTIFY_ARTIST = re.compile(r"https://open\.spotify\.com/artist/([0-9A-Za-z]{22})")


async def _lookup(http: SafeHttp, path: str, params: dict[str, str]) -> dict[str, Any]:
    for pause in (*BUSY_PAUSES_SECONDS, None):
        try:
            return as_dict(await http.get_json(f"{API}/{path}", params={**params, "fmt": "json"}))
        except BlockedRequest as exc:
            if exc.status == 404:
                return {}
            if exc.status != 503 or pause is None:
                raise
            await asyncio.sleep(pause)
    return {}


async def spotify_artists(http: SafeHttp, deezer_artist_id: str) -> list[str]:
    """The Spotify artist ids MusicBrainz lists for the artist of a Deezer artist page."""
    if not (deezer_artist_id.isascii() and deezer_artist_id.isdigit()):
        return []
    page = await _lookup(
        http, "url", {"resource": DEEZER_ARTIST.format(id=deezer_artist_id), "inc": "artist-rels"}
    )
    mbids = [
        mbid
        for relation in as_list(page.get("relations"))
        if isinstance(mbid := as_dict(as_dict(relation).get("artist")).get("id"), str)
        and _MBID.fullmatch(mbid)
    ]
    ids: list[str] = []
    for mbid in mbids[:MAX_ARTISTS]:
        artist = await _lookup(http, f"artist/{mbid}", {"inc": "url-rels"})
        for relation in as_list(artist.get("relations")):
            resource = as_dict(as_dict(relation).get("url")).get("resource")
            match = _SPOTIFY_ARTIST.fullmatch(resource) if isinstance(resource, str) else None
            if match and match[1] not in ids:
                ids.append(match[1])
    return ids
