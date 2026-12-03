import json
from typing import Any, Literal

from app.resolver.types import Candidate


async def public_dns(host: str) -> list[str]:
    return ["93.184.216.34"]


def next_data_page(payload: dict[str, Any]) -> str:
    return (
        '<html><head><script id="__NEXT_DATA__" type="application/json">'
        f"{json.dumps(payload)}</script></head><body></body></html>"
    )


def meta_page(tags: dict[str, str]) -> str:
    rendered = "".join(
        f'<meta {"name" if key.startswith("music:") else "property"}="{key}" content="{value}">'
        for key, value in tags.items()
    )
    return f"<html><head>{rendered}</head><body></body></html>"


def track_list_page(rows: list[tuple[str, str, str, int]]) -> str:
    """A Spotify artist's embed player listing (id, title, artists, length) rows."""
    track_list = [
        {"uri": f"spotify:track:{item}", "title": title, "subtitle": artists, "duration": length}
        for item, title, artists, length in rows
    ]
    entity = {"trackList": track_list}
    return next_data_page({"props": {"pageProps": {"state": {"data": {"entity": entity}}}}})


class FakeCatalog:
    """Stands in for ytmusicapi in tests."""

    def __init__(
        self,
        songs: dict[str, tuple[Candidate, str]] | None = None,
        results: dict[str, list[Candidate]] | None = None,
        broken: bool = False,
    ) -> None:
        self.songs = songs or {}
        self.results = results or {}
        self.broken = broken
        self.searches: list[tuple[str, str, str]] = []

    async def song(self, video_id: str) -> tuple[Candidate, str] | None:
        if self.broken:
            raise RuntimeError("ytmusicapi changed its response format")
        return self.songs.get(video_id)

    async def search(
        self, title: str, artist: str, kind: Literal["songs", "videos"]
    ) -> list[Candidate]:
        self.searches.append((title, artist, kind))
        if self.broken:
            raise RuntimeError("ytmusicapi changed its response format")
        return self.results.get(kind, [])


def candidate(platform: Any, item_id: str, title: str, artist: str, seconds: int) -> Candidate:
    urls = {
        "youtube_music": f"https://music.youtube.com/watch?v={item_id}",
        "youtube": f"https://www.youtube.com/watch?v={item_id}",
    }
    return Candidate(
        platform=platform,
        id=item_id,
        url=urls.get(platform, f"https://example.invalid/{item_id}"),
        title=title,
        artist=artist,
        duration_ms=seconds * 1000,
    )
