import re

from app.resolver.safe_http import SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list

# Spotify's own search needs an API key. ListenBrainz (MetaBrainz, a non-profit) keeps a public,
# keyless mapping from names to Spotify tracks. It is a "labs" endpoint and may change: a failure
# only leaves Spotify with its search link.
SPOTIFY_IDS = "https://labs.api.listenbrainz.org/spotify-id-from-metadata/json"
_SPOTIFY_ID = re.compile(r"[0-9A-Za-z]{22}")


async def spotify_ids(http: SafeHttp, artist: str, title: str, album: str = "") -> list[str]:
    """Spotify track ids for a song, best first; the album narrows them to that release."""
    rows = await http.get_json(
        SPOTIFY_IDS, params={"artist_name": artist, "release_name": album, "track_name": title}
    )
    ids: list[str] = []
    for row in as_list(rows):
        for item in as_list(as_dict(row).get("spotify_track_ids")):
            if isinstance(item, str) and _SPOTIFY_ID.fullmatch(item) and item not in ids:
                ids.append(item)
    return ids
