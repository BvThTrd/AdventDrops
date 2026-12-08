from typing import Any
from urllib.parse import parse_qs, urlencode, urlsplit, urlunsplit

from app.resolver.safe_http import SafeHttp
from app.resolver.types import Candidate

LOOKUP = "https://itunes.apple.com/lookup"
SEARCH = "https://itunes.apple.com/search"


def _clean_view_url(url: str) -> str:
    parts = urlsplit(url)
    track = parse_qs(parts.query).get("i")
    query = urlencode({"i": track[0]}) if track else ""
    return urlunsplit(("https", "music.apple.com", parts.path, query, ""))


def _candidate(item: dict[str, Any], country: str) -> Candidate | None:
    if item.get("kind") != "song" or not isinstance(item.get("trackId"), int):
        return None
    track_id = str(item["trackId"])
    view = item.get("trackViewUrl")
    url = (
        _clean_view_url(view)
        if isinstance(view, str) and view.startswith("https://music.apple.com/")
        else f"https://music.apple.com/{country}/song/{track_id}"
    )
    artwork = item.get("artworkUrl100")
    duration = item.get("trackTimeMillis")
    return Candidate(
        platform="apple_music",
        id=track_id,
        url=url,
        title=str(item.get("trackName") or ""),
        artist=str(item.get("artistName") or ""),
        duration_ms=duration if isinstance(duration, int) else None,
        artwork_url=artwork.replace("100x100bb", "600x600bb") if isinstance(artwork, str) else None,
        album=str(item["collectionName"]) if item.get("collectionName") else None,
    )


async def lookup(http: SafeHttp, track_id: str, country: str) -> Candidate | None:
    data = await http.get_json(LOOKUP, params={"id": track_id, "country": country})
    for item in data.get("results", []) if isinstance(data, dict) else []:
        if isinstance(item, dict) and (found := _candidate(item, country)):
            return found
    return None


async def search(http: SafeHttp, title: str, artist: str, country: str) -> list[Candidate]:
    params = {
        "term": f"{artist} {title}",
        "media": "music",
        "entity": "song",
        "limit": 10,
        "country": country,
    }
    data = await http.get_json(SEARCH, params=params)
    items = data.get("results", []) if isinstance(data, dict) else []
    return [
        found for item in items if isinstance(item, dict) and (found := _candidate(item, country))
    ]
