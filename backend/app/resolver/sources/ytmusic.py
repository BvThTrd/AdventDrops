import asyncio
from collections.abc import Callable
from typing import Any, Literal

from ytmusicapi import YTMusic

from app.resolver.match import clean_channel, split_video_title
from app.resolver.safe_http import Throttle
from app.resolver.types import Candidate

CALL_TIMEOUT_SECONDS = 10
ART_TRACK = "MUSIC_VIDEO_TYPE_ATV"
USER_UPLOAD = "MUSIC_VIDEO_TYPE_UGC"


def _thumbnail(item: dict[str, Any]) -> str | None:
    thumbnails = item.get("thumbnails") or (item.get("thumbnail") or {}).get("thumbnails") or []
    return thumbnails[-1].get("url") if thumbnails and isinstance(thumbnails[-1], dict) else None


class YouTubeMusic:
    """ytmusicapi (YouTube Music's unofficial internal API) behind one lock and the throttle."""

    def __init__(self, throttle: Throttle) -> None:
        self._throttle = throttle
        self._client: YTMusic | None = None
        self._lock = asyncio.Lock()

    async def _call[T](self, call: Callable[[YTMusic], T]) -> T:
        async with self._lock:
            async with self._throttle.slot("music.youtube.com"):
                pass
            if self._client is None:
                self._client = await asyncio.to_thread(YTMusic)
            return await asyncio.wait_for(
                asyncio.to_thread(call, self._client), timeout=CALL_TIMEOUT_SECONDS
            )

    async def song(self, video_id: str) -> tuple[Candidate, str] | None:
        data = await self._call(lambda client: client.get_song(video_id))
        details = data.get("videoDetails") if isinstance(data, dict) else None
        if not isinstance(details, dict) or details.get("videoId") != video_id:
            return None
        kind = str(details.get("musicVideoType") or "")
        title, author = str(details.get("title") or ""), str(details.get("author") or "")
        if kind == USER_UPLOAD:
            artist, title = split_video_title(title, author)
        else:
            artist = clean_channel(author)
        seconds = str(details.get("lengthSeconds") or "")
        candidate = Candidate(
            platform="youtube",
            id=video_id,
            url=f"https://www.youtube.com/watch?v={video_id}",
            title=title,
            artist=artist,
            duration_ms=int(seconds) * 1000 if seconds.isdigit() else None,
            artwork_url=_thumbnail(details),
        )
        return candidate, kind

    async def search(
        self, title: str, artist: str, kind: Literal["songs", "videos"]
    ) -> list[Candidate]:
        query = f"{artist} {title}"
        results = await self._call(lambda client: client.search(query, filter=kind, limit=10))
        candidates = []
        for item in results if isinstance(results, list) else []:
            video_id = item.get("videoId") if isinstance(item, dict) else None
            if not video_id:
                continue
            artists = item.get("artists") or []
            names = [a["name"] for a in artists if isinstance(a, dict) and a.get("name")]
            seconds = item.get("duration_seconds")
            on_music = kind == "songs"
            candidates.append(
                Candidate(
                    platform="youtube_music" if on_music else "youtube",
                    id=video_id,
                    url=(
                        f"https://music.youtube.com/watch?v={video_id}"
                        if on_music
                        else f"https://www.youtube.com/watch?v={video_id}"
                    ),
                    title=str(item.get("title") or ""),
                    artist=", ".join(names),
                    duration_ms=seconds * 1000 if isinstance(seconds, int) else None,
                    artwork_url=_thumbnail(item),
                )
            )
        return candidates
