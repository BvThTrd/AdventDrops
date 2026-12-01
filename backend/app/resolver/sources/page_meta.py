import json
import re
from typing import Any

from selectolax.lexbor import LexborHTMLParser

from app.resolver.safe_http import SafeHttp
from app.resolver.types import Candidate

_TIDAL_DESCRIPTION = re.compile(r"Listen to (?P<title>.+) on TIDAL")


def meta_tags(html: str) -> dict[str, str]:
    tags: dict[str, str] = {}
    for node in LexborHTMLParser(html).css("meta"):
        key = node.attributes.get("property") or node.attributes.get("name")
        value = node.attributes.get("content")
        if key and value and key not in tags:
            tags[key] = value
    return tags


def next_data(html: str) -> dict[str, Any] | None:
    """The JSON a Next.js page embeds; only the fields we read are kept by the callers."""
    node = LexborHTMLParser(html).css_first("script#__NEXT_DATA__")
    if node is None:
        return None
    try:
        data = json.loads(node.text())
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def as_dict(value: object) -> dict[str, Any]:
    return value if isinstance(value, dict) else {}


def as_list(value: object) -> list[Any]:
    return value if isinstance(value, list) else []


def dig(data: Any, *path: str) -> Any:
    for key in path:
        if not isinstance(data, dict):
            return None
        data = data.get(key)
    return data


async def tidal(http: SafeHttp, track_id: str) -> Candidate | None:
    tags = meta_tags(await http.get_text(f"https://tidal.com/browse/track/{track_id}"))
    match = _TIDAL_DESCRIPTION.fullmatch(tags.get("og:description", ""))
    if match is None:
        return None
    title = match["title"]
    combined = tags.get("og:title", "")
    artist = combined.removesuffix(f" - {title}") if combined.endswith(f" - {title}") else ""
    if not artist:
        return None
    return Candidate(
        platform="tidal",
        id=track_id,
        url=f"https://tidal.com/track/{track_id}",
        title=title,
        artist=artist,
        artwork_url=tags.get("og:image"),
    )
