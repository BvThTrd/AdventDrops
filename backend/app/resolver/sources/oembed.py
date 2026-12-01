from app.resolver.match import split_video_title
from app.resolver.safe_http import SafeHttp
from app.resolver.types import Candidate


async def soundcloud(http: SafeHttp, path: str) -> Candidate | None:
    url = f"https://soundcloud.com/{path}"
    data = await http.get_json(
        "https://soundcloud.com/oembed", params={"format": "json", "url": url}
    )
    if not isinstance(data, dict) or not data.get("title"):
        return None
    author = str(data.get("author_name") or "")
    title = str(data["title"]).removesuffix(f" by {author}") if author else str(data["title"])
    return Candidate(
        platform="soundcloud",
        id=path,
        url=url,
        title=title,
        artist=author,
        artwork_url=data.get("thumbnail_url"),
    )


async def youtube(http: SafeHttp, video_id: str) -> Candidate | None:
    url = f"https://www.youtube.com/watch?v={video_id}"
    data = await http.get_json(
        "https://www.youtube.com/oembed", params={"format": "json", "url": url}
    )
    if not isinstance(data, dict) or not data.get("title"):
        return None
    artist, title = split_video_title(str(data["title"]), str(data.get("author_name") or ""))
    return Candidate(
        platform="youtube",
        id=video_id,
        url=url,
        title=title,
        artist=artist,
        artwork_url=data.get("thumbnail_url"),
    )
