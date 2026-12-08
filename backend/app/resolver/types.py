from dataclasses import dataclass
from typing import Any, Literal

Platform = Literal[
    "spotify",
    "apple_music",
    "youtube_music",
    "youtube",
    "deezer",
    "soundcloud",
    "tidal",
    "amazon_music",
]
PLATFORMS: tuple[Platform, ...] = (
    "spotify",
    "apple_music",
    "youtube_music",
    "youtube",
    "deezer",
    "soundcloud",
    "tidal",
    "amazon_music",
)
Badge = Literal["exact", "matched", "search"]


@dataclass(frozen=True)
class SourceRef:
    """A pasted link reduced to (platform, id); the original URL is never fetched."""

    platform: Platform
    id: str
    url: str
    country: str | None = None

    @property
    def cache_key(self) -> str:
        return f"{self.platform}:{self.id}"


@dataclass(frozen=True)
class ShortLink:
    url: str


@dataclass(frozen=True)
class Candidate:
    platform: Platform
    id: str
    url: str
    title: str
    artist: str
    duration_ms: int | None = None
    artwork_url: str | None = None
    isrc: str | None = None
    album: str | None = None
    # The platform's own id for the main artist, when it gives one (Deezer does).
    artist_id: str | None = None
    # The other artists credited on the song (featuring), as (name, the platform's artist id),
    # when the platform lists them (Deezer does, on a track's own page).
    featured: tuple[tuple[str, str], ...] = ()


@dataclass(frozen=True)
class Link:
    url: str
    badge: Badge
    method: str
    id: str | None = None

    def to_dict(self) -> dict[str, str]:
        data = {"url": self.url, "badge": self.badge, "method": self.method}
        if self.id:
            data["id"] = self.id
        return data


@dataclass(frozen=True)
class Resolved:
    source: SourceRef
    title: str
    artist: str
    duration_ms: int | None
    artwork_url: str | None
    isrc: str | None
    links: dict[Platform, Link]

    def to_payload(self) -> dict[str, Any]:
        return {
            "source_platform": self.source.platform,
            "source_url": self.source.url,
            "title": self.title,
            "artist": self.artist,
            "duration_ms": self.duration_ms,
            "artwork_url": self.artwork_url,
            "isrc": self.isrc,
            "links": {platform: link.to_dict() for platform, link in self.links.items()},
        }
