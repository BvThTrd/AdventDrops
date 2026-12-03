import asyncio
import re
from typing import Any

from app.resolver.match import normalize
from app.resolver.safe_http import BlockedRequest, SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list

# MusicBrainz (run by MetaBrainz, a non-profit) links each artist's pages across sites. It leads
# from the artist a catalog match names to the same artist on Spotify, without a key.
API = "https://musicbrainz.org/ws/2"
DEEZER_ARTIST = "https://www.deezer.com/artist/{id}"
# MusicBrainz answers 503 when it is busy: two more tries, after longer and longer pauses.
BUSY_PAUSES_SECONDS = (1.5, 3.0)
# Artists looked at per way of finding them (one Deezer page, or one name), at most.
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


async def spotify_artists(http: SafeHttp, name: str, deezer_artist_id: str | None) -> list[str]:
    """Spotify artist ids for an artist MusicBrainz knows: by their Deezer page when it has it,
    or else by their exact name. A namesake may come back too: the caller checks the song."""
    checked: set[str] = set()
    if deezer_artist_id and deezer_artist_id.isascii() and deezer_artist_id.isdigit():
        page = await _lookup(
            http,
            "url",
            {"resource": DEEZER_ARTIST.format(id=deezer_artist_id), "inc": "artist-rels"},
        )
        relations = as_list(page.get("relations"))
        mbids = [as_dict(as_dict(relation).get("artist")).get("id") for relation in relations]
        found = await _spotify_links(http, mbids, checked)
        if found:
            return found
    wanted = normalize(name)
    if not wanted:
        return []
    # Inside a quoted phrase only quotes and backslashes mean something to the search.
    phrase = " ".join(name.replace("\\", " ").replace('"', " ").split())
    page = await _lookup(http, "artist", {"query": f'artist:"{phrase}"', "limit": "5"})
    mbids = [
        as_dict(artist).get("id")
        for artist in as_list(page.get("artists"))
        if normalize(str(as_dict(artist).get("name") or "")) == wanted
    ]
    return await _spotify_links(http, mbids, checked)


async def _spotify_links(http: SafeHttp, mbids: list[Any], checked: set[str]) -> list[str]:
    """The Spotify artist pages linked from these MusicBrainz artists, each artist read once."""
    ids: list[str] = []
    fresh = [mbid for mbid in mbids if isinstance(mbid, str) and _MBID.fullmatch(mbid)]
    for mbid in [mbid for mbid in dict.fromkeys(fresh) if mbid not in checked][:MAX_ARTISTS]:
        checked.add(mbid)
        artist = await _lookup(http, f"artist/{mbid}", {"inc": "url-rels"})
        for relation in as_list(artist.get("relations")):
            resource = as_dict(as_dict(relation).get("url")).get("resource")
            match = _SPOTIFY_ARTIST.fullmatch(resource) if isinstance(resource, str) else None
            if match and match[1] not in ids:
                ids.append(match[1])
    return ids
