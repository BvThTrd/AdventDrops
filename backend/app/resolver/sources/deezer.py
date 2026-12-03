import re
from typing import Any

from app.resolver.safe_http import SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list
from app.resolver.types import Candidate

API = "https://api.deezer.com"
_ISRC = re.compile(r"[A-Z]{2}[A-Z0-9]{3}\d{7}")


def _featured(item: dict[str, Any], main_id: object) -> tuple[tuple[str, str], ...]:
    """The song's other credited artists, in Deezer's order: only a track's own page lists them."""
    found: list[tuple[str, str]] = []
    for contributor in as_list(item.get("contributors")):
        entry = as_dict(contributor)
        artist_id, name = entry.get("id"), entry.get("name")
        if not isinstance(artist_id, int) or artist_id == main_id:
            continue
        if isinstance(name, str) and name.strip() and (name, str(artist_id)) not in found:
            found.append((name, str(artist_id)))
    return tuple(found)


def _candidate(item: dict[str, Any]) -> Candidate | None:
    if not isinstance(item.get("id"), int):
        return None
    artist = as_dict(item.get("artist"))
    album = as_dict(item.get("album"))
    duration = item.get("duration")
    return Candidate(
        platform="deezer",
        id=str(item["id"]),
        url=f"https://www.deezer.com/track/{item['id']}",
        title=str(item.get("title") or ""),
        artist=str(artist.get("name") or ""),
        duration_ms=duration * 1000 if isinstance(duration, int) else None,
        artwork_url=album.get("cover_xl") or album.get("cover_big"),
        isrc=item.get("isrc") if isinstance(item.get("isrc"), str) else None,
        album=str(album["title"]) if album.get("title") else None,
        artist_id=str(artist["id"]) if isinstance(artist.get("id"), int) else None,
        featured=_featured(item, artist.get("id")),
    )


async def track(http: SafeHttp, track_id: str) -> Candidate | None:
    data = await http.get_json(f"{API}/track/{track_id}")
    return _candidate(data) if isinstance(data, dict) and "error" not in data else None


async def by_isrc(http: SafeHttp, isrc: str) -> Candidate | None:
    if not _ISRC.fullmatch(isrc):
        return None
    data = await http.get_json(f"{API}/track/isrc:{isrc}")
    return _candidate(data) if isinstance(data, dict) and "error" not in data else None


async def search(http: SafeHttp, title: str, artist: str) -> list[Candidate]:
    clean_title, clean_artist = title.replace('"', ""), artist.replace('"', "")
    for query in (
        f'artist:"{clean_artist}" track:"{clean_title}"',
        f"{clean_artist} {clean_title}",
    ):
        data = await http.get_json(f"{API}/search", params={"q": query, "limit": 10})
        items = data.get("data") if isinstance(data, dict) else None
        if items:
            return [
                found for item in items if isinstance(item, dict) and (found := _candidate(item))
            ]
    return []
