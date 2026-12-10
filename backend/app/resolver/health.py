import time
from typing import Any

from app.resolver.service import ResolveError, Resolver
from app.resolver.types import PLATFORMS

HEALTH_SONGS = (
    "https://www.deezer.com/track/3135556",
    "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
)


async def run_health_check(resolver: Resolver) -> dict[str, Any]:
    """Resolves three well-known songs, bypassing the cache, and grades each platform."""
    songs: list[dict[str, Any]] = []
    for url in HEALTH_SONGS:
        started = time.monotonic()
        try:
            resolved = await resolver.resolve_url(url)
        except ResolveError as exc:
            songs.append({"url": url, "ok": False, "error": exc.code, "badges": {}})
            continue
        songs.append(
            {
                "url": url,
                "ok": True,
                "title": resolved.title,
                "artist": resolved.artist,
                "seconds": round(time.monotonic() - started, 1),
                "badges": {platform: link.badge for platform, link in resolved.links.items()},
            }
        )
    platforms = {}
    for platform in PLATFORMS:
        found = sum(1 for song in songs if song["badges"].get(platform) in {"exact", "matched"})
        platforms[platform] = {"found": found, "of": len(songs)}
    return {"songs": songs, "platforms": platforms}


# Platforms the resolver can search for without the song being pasted from them. SoundCloud, TIDAL
# and Amazon Music only get an exact link from a paste, so they are not graded here.
SEARCHED_PLATFORMS = ("spotify", "apple_music", "youtube_music", "youtube", "deezer")


def health_problems(report: dict[str, Any]) -> list[str]:
    """Names what is broken in a health report: a song that failed, or a searched platform that
    found none of the test songs."""
    problems = [
        f"{song['url']} failed ({song['error']})" for song in report["songs"] if not song["ok"]
    ]
    for platform in SEARCHED_PLATFORMS:
        if report["platforms"][platform]["found"] == 0:
            problems.append(f"{platform} found none of the test songs")
    return problems
