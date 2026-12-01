import re
from urllib.parse import parse_qs, urlsplit

from app.resolver.types import ShortLink, SourceRef

MAX_URL_LENGTH = 500
SHORT_LINK_HOSTS = frozenset(
    {"spotify.link", "spotify.app.link", "deezer.page.link", "link.deezer.com", "on.soundcloud.com"}
)
_SPOTIFY_ID = re.compile(r"[A-Za-z0-9]{22}")
_YOUTUBE_ID = re.compile(r"[A-Za-z0-9_-]{11}")
_NUMBER = re.compile(r"\d{1,15}")
_SLUG = re.compile(r"[A-Za-z0-9_-]{1,120}")
_LOCALE = re.compile(r"[a-z]{2}(-[a-z]{2})?")
_COUNTRY = re.compile(r"[a-z]{2}")
_SOUNDCLOUD_NOT_TRACKS = frozenset(
    {
        "sets",
        "likes",
        "reposts",
        "followers",
        "following",
        "albums",
        "tracks",
        "popular-tracks",
        "comments",
        "playlists",
    }
)
_SOUNDCLOUD_NOT_USERS = frozenset(
    {"discover", "stream", "you", "search", "upload", "charts", "pages", "jobs", "settings"}
)


_AMAZON_MUSIC_HOST = re.compile(
    r"music\.amazon\.(com|ca|fr|de|es|it|in|nl|se|pl|co\.uk|co\.jp|com\.au|com\.br|com\.mx)"
)


def is_amazon_music_url(url: str) -> bool:
    parts = urlsplit(url)
    return parts.scheme == "https" and bool(_AMAZON_MUSIC_HOST.fullmatch(parts.hostname or ""))


class UnsupportedUrl(ValueError):
    def __init__(self, reason: str) -> None:
        super().__init__(reason)
        self.reason = reason


def _spotify(track_id: str) -> SourceRef:
    if not _SPOTIFY_ID.fullmatch(track_id):
        raise UnsupportedUrl("not_a_track")
    return SourceRef("spotify", track_id, f"https://open.spotify.com/track/{track_id}")


def parse_music_url(raw: str, default_country: str) -> SourceRef | ShortLink:
    text = raw.strip()
    if not text or len(text) > MAX_URL_LENGTH:
        raise UnsupportedUrl("not_a_link")
    if text.lower().startswith("spotify:track:"):
        return _spotify(text.split(":")[2])
    if "://" not in text:
        text = f"https://{text}"
    parts = urlsplit(text)
    if parts.scheme.lower() not in {"http", "https"} or not parts.hostname:
        raise UnsupportedUrl("not_a_link")
    host = parts.hostname.lower().removeprefix("www.").removeprefix("m.")
    segments = [segment for segment in parts.path.split("/") if segment]
    query = parse_qs(parts.query)

    if host in SHORT_LINK_HOSTS:
        if not segments or not all(_SLUG.fullmatch(segment) for segment in segments):
            raise UnsupportedUrl("not_a_track")
        return ShortLink(f"https://{host}/{'/'.join(segments)}")
    if host in {"open.spotify.com", "play.spotify.com"}:
        return _parse_spotify(segments)
    if host in {"youtube.com", "music.youtube.com", "youtube-nocookie.com", "youtu.be"}:
        return _parse_youtube(host, segments, query)
    if host == "deezer.com":
        return _parse_deezer(segments)
    if host in {"music.apple.com", "itunes.apple.com", "geo.music.apple.com"}:
        return _parse_apple(segments, query, default_country)
    if host == "soundcloud.com":
        return _parse_soundcloud(segments)
    if host in {"tidal.com", "listen.tidal.com"}:
        return _parse_tidal(segments)
    if host.startswith(("music.amazon.", "amazon.")):
        raise UnsupportedUrl("amazon_source")
    raise UnsupportedUrl("unknown_platform")


def _parse_spotify(segments: list[str]) -> SourceRef:
    if segments and segments[0].startswith("intl-"):
        segments = segments[1:]
    if segments[:1] == ["embed"]:
        segments = segments[1:]
    if len(segments) >= 2 and segments[0] == "track":
        return _spotify(segments[1])
    raise UnsupportedUrl("not_a_track")


def _parse_youtube(host: str, segments: list[str], query: dict[str, list[str]]) -> SourceRef:
    if host == "youtu.be":
        video = segments[0] if segments else ""
    elif segments[:1] == ["watch"]:
        video = query.get("v", [""])[0]
    elif len(segments) >= 2 and segments[0] in {"shorts", "embed", "live", "v"}:
        video = segments[1]
    else:
        raise UnsupportedUrl("not_a_track")
    if not _YOUTUBE_ID.fullmatch(video):
        raise UnsupportedUrl("not_a_track")
    if host == "music.youtube.com":
        return SourceRef("youtube_music", video, f"https://music.youtube.com/watch?v={video}")
    return SourceRef("youtube", video, f"https://www.youtube.com/watch?v={video}")


def _parse_deezer(segments: list[str]) -> SourceRef:
    if segments and _LOCALE.fullmatch(segments[0]):
        segments = segments[1:]
    if len(segments) >= 2 and segments[0] == "track" and _NUMBER.fullmatch(segments[1]):
        return SourceRef("deezer", segments[1], f"https://www.deezer.com/track/{segments[1]}")
    raise UnsupportedUrl("not_a_track")


def _parse_apple(
    segments: list[str], query: dict[str, list[str]], default_country: str
) -> SourceRef:
    has_country = bool(segments) and bool(_COUNTRY.fullmatch(segments[0]))
    country = segments[0] if has_country else default_country
    rest = segments[1:] if has_country else segments
    track = query.get("i", [""])[0]
    if not track and len(rest) >= 2 and rest[0] == "song":
        track = rest[-1]
    if not _NUMBER.fullmatch(track):
        raise UnsupportedUrl("not_a_track")
    return SourceRef(
        "apple_music", track, f"https://music.apple.com/{country}/song/{track}", country=country
    )


def _parse_soundcloud(segments: list[str]) -> SourceRef:
    is_private = len(segments) == 3 and segments[2].startswith("s-")
    if (
        len(segments) not in {2, 3}
        or (len(segments) == 3 and not is_private)
        or not all(_SLUG.fullmatch(segment) for segment in segments)
        or segments[0] in _SOUNDCLOUD_NOT_USERS
        or segments[1] in _SOUNDCLOUD_NOT_TRACKS
    ):
        raise UnsupportedUrl("not_a_track")
    path = "/".join(segments)
    return SourceRef("soundcloud", path, f"https://soundcloud.com/{path}")


def _parse_tidal(segments: list[str]) -> SourceRef:
    if segments[:1] == ["browse"]:
        segments = segments[1:]
    if len(segments) >= 2 and segments[0] == "track" and _NUMBER.fullmatch(segments[1]):
        return SourceRef("tidal", segments[1], f"https://tidal.com/track/{segments[1]}")
    raise UnsupportedUrl("not_a_track")
