from typing import Any

from app.resolver.safe_http import SafeHttp
from app.resolver.sources.page_meta import as_dict, as_list, dig, meta_tags, next_data
from app.resolver.types import Candidate

EMBED = "https://open.spotify.com/embed/track/{id}"
PAGE = "https://open.spotify.com/track/{id}"
_DESCRIPTION_SEPARATOR = f" {chr(0xB7)} "


def _from_embed(track_id: str, entity: dict[str, Any]) -> Candidate | None:
    names = [
        str(name)
        for artist in as_list(entity.get("artists"))
        if (name := as_dict(artist).get("name"))
    ]
    title = entity.get("name") or entity.get("title")
    if not title or not names:
        return None
    images = [as_dict(image) for image in as_list(dig(entity, "visualIdentity", "image"))]
    biggest = max(images, key=lambda image: image.get("maxWidth") or 0, default={})
    duration = entity.get("duration")
    return Candidate(
        platform="spotify",
        id=track_id,
        url=PAGE.format(id=track_id),
        title=str(title),
        artist=", ".join(names),
        duration_ms=duration if isinstance(duration, int) else None,
        artwork_url=biggest.get("url"),
    )


def _from_page(track_id: str, html: str) -> Candidate | None:
    tags = meta_tags(html)
    description = tags.get("og:description", "")
    title = tags.get("og:title")
    if not title or _DESCRIPTION_SEPARATOR not in description:
        return None
    seconds = tags.get("music:duration", "")
    return Candidate(
        platform="spotify",
        id=track_id,
        url=PAGE.format(id=track_id),
        title=title,
        artist=description.split(_DESCRIPTION_SEPARATOR, 1)[0],
        duration_ms=int(seconds) * 1000 if seconds.isdigit() else None,
        artwork_url=tags.get("og:image"),
    )


async def track(http: SafeHttp, track_id: str) -> Candidate | None:
    entity = dig(next_data(await http.get_text(EMBED.format(id=track_id))), "props", "pageProps")
    entity = dig(entity, "state", "data", "entity")
    if isinstance(entity, dict) and (found := _from_embed(track_id, entity)):
        return found
    return _from_page(track_id, await http.get_text(PAGE.format(id=track_id)))
