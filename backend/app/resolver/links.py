from typing import Any
from urllib.parse import quote

from app.resolver.types import Platform

SONGLINK_PREFIXES: tuple[tuple[Platform, str], ...] = (
    ("deezer", "d"),
    ("spotify", "s"),
    ("youtube", "y"),
    ("apple_music", "i"),
)


def search_link(platform: Platform, title: str, artist: str, country: str) -> str:
    query = quote(f"{artist} {title}".strip(), safe="")
    match platform:
        case "spotify":
            return f"https://open.spotify.com/search/{query}"
        case "apple_music":
            return f"https://music.apple.com/{country}/search?term={query}"
        case "youtube_music":
            return f"https://music.youtube.com/search?q={query}"
        case "youtube":
            return f"https://www.youtube.com/results?search_query={query}"
        case "deezer":
            return f"https://www.deezer.com/search/{query}"
        case "soundcloud":
            return f"https://soundcloud.com/search/sounds?q={query}"
        case "tidal":
            return f"https://listen.tidal.com/search?q={query}"
        case "amazon_music":
            return f"https://music.amazon.com/search/{query}"


def embed_url(platform: str, link: dict[str, Any]) -> str | None:
    """Official player URL for a found track; None for search links."""
    if link.get("badge") == "search":
        return None
    item = link.get("id")
    url = str(link.get("url", ""))
    match platform:
        case "spotify" if item:
            return f"https://open.spotify.com/embed/track/{item}"
        case "youtube" | "youtube_music" if item:
            return f"https://www.youtube-nocookie.com/embed/{item}"
        case "deezer" if item:
            return f"https://widget.deezer.com/widget/dark/track/{item}"
        case "apple_music" if url.startswith("https://music.apple.com/"):
            return url.replace("https://music.apple.com/", "https://embed.music.apple.com/", 1)
        case "soundcloud" if url.startswith("https://soundcloud.com/"):
            return (
                f"https://w.soundcloud.com/player/?url={quote(url, safe='')}"
                "&color=%23ff3d5a&visual=true"
            )
        case "tidal" if item:
            return f"https://embed.tidal.com/tracks/{item}"
    return None


def exact_items(links: dict[str, Any]) -> set[tuple[str, str]]:
    """The platform items a song's links name for certain, as (platform, item id): the pasted
    link itself, and every other link the lookup is sure is the very song."""
    return {
        (platform, str(link["id"]))
        for platform, link in links.items()
        if isinstance(link, dict) and link.get("badge") == "exact" and link.get("id")
    }


def songlink_url(links: dict[str, dict[str, Any]]) -> str | None:
    for platform, prefix in SONGLINK_PREFIXES:
        link = links.get(platform) or {}
        if link.get("badge") == "exact" and link.get("id"):
            return f"https://song.link/{prefix}/{link['id']}"
    return None
