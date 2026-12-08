from app.resolver.parse import UnsupportedUrl, is_amazon_music_url, parse_music_url
from app.resolver.safe_http import SafeHttp
from app.resolver.sources.page_meta import dig, next_data
from app.resolver.types import Platform, SourceRef

PAGE_PREFIX: dict[str, str] = {
    "deezer": "d",
    "spotify": "s",
    "youtube": "y",
    "youtube_music": "y",
    "apple_music": "i",
}
SONGLINK_PLATFORMS: dict[str, Platform] = {
    "spotify": "spotify",
    "appleMusic": "apple_music",
    "youtube": "youtube",
    "youtubeMusic": "youtube_music",
    "deezer": "deezer",
    "soundcloud": "soundcloud",
    "tidal": "tidal",
    "amazonMusic": "amazon_music",
}


def _accept(platform: Platform, url: str, country: str) -> tuple[str, str | None] | None:
    """Keeps only links that parse back to a track on the platform they claim."""
    if platform == "amazon_music":
        return (url, None) if is_amazon_music_url(url) else None
    try:
        parsed = parse_music_url(url, country)
    except UnsupportedUrl:
        return None
    if isinstance(parsed, SourceRef) and parsed.platform == platform:
        return parsed.url, parsed.id
    return None


async def links(
    http: SafeHttp, ref: SourceRef, country: str
) -> dict[Platform, tuple[str, str | None]]:
    """Reads the public song.link page (unofficial, off by default) for unsearchable platforms."""
    prefix = PAGE_PREFIX.get(ref.platform)
    if prefix is None:
        return {}
    sections = dig(next_data(await http.get_text(f"https://song.link/{prefix}/{ref.id}")), "props")
    sections = dig(sections, "pageProps", "pageData", "sections")
    found: dict[Platform, tuple[str, str | None]] = {}
    for section in sections if isinstance(sections, list) else []:
        for link in section.get("links", []) if isinstance(section, dict) else []:
            platform = SONGLINK_PLATFORMS.get(str(link.get("platform")))
            url = link.get("url")
            if platform and isinstance(url, str) and (accepted := _accept(platform, url, country)):
                found.setdefault(platform, accepted)
    return found
