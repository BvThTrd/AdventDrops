import re
import unicodedata
from collections.abc import Iterable

from rapidfuzz import fuzz

from app.resolver.types import Badge, Candidate

TITLE_THRESHOLD = 88
ARTIST_THRESHOLD = 80
EXACT_TITLE = 97
EXACT_ARTIST = 95
EXACT_DURATION_MS = 2000

_NOISE_WORDS = (
    r"official|video|audio|lyrics?|visuali[sz]er|hd|4k|explicit|clean|m/?v|"
    r"remaster(ed)?|clip officiel|audio officiel|music video|edition"
)
_BRACKETED_NOISE = re.compile(rf"\s*[(\[][^)\]]*\b({_NOISE_WORDS})\b[^)\]]*[)\]]", re.IGNORECASE)
_FEATURING = re.compile(r"\s*[(\[]?\b(feat\.?|ft\.?|featuring)\s[^)\]]*[)\]]?", re.IGNORECASE)
_REMASTER_SUFFIX = re.compile(
    r"\s+-\s+(\d{4}\s+)?(digital\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?$", re.IGNORECASE
)
_CHANNEL_SUFFIX = re.compile(r"(\s*-\s*topic|vevo|\s+official)$", re.IGNORECASE)
_DASHES = "-" + chr(0x2013) + chr(0x2014)
_TITLE_SEPARATOR = re.compile(rf"\s[{re.escape(_DASHES)}]\s")
_ARTIST_SPLIT = re.compile(r",|&|\s+x\s+|\s+and\s+|\s+et\s+", re.IGNORECASE)


_PARENTHETICAL = re.compile(r"\s*[(\[][^)\]]*[)\]]")


def search_title(title: str) -> str:
    """What to type in a search box: no brackets, no ' - Remastered' style suffix.

    Matching still compares full titles, so versions (remix, live, radio edit) stay distinct.
    """
    short = _TITLE_SEPARATOR.split(_PARENTHETICAL.sub("", title), maxsplit=1)[0].strip()
    return short or title


def normalize(text: str) -> str:
    decomposed = unicodedata.normalize("NFKD", text)
    stripped = "".join(char for char in decomposed if not unicodedata.combining(char))
    return " ".join(re.sub(r"[^a-z0-9]+", " ", stripped.lower()).split())


def clean_title(title: str) -> str:
    title = _BRACKETED_NOISE.sub("", title)
    title = _FEATURING.sub("", title)
    title = _REMASTER_SUFFIX.sub("", title)
    return normalize(title)


def clean_channel(channel: str) -> str:
    return _CHANNEL_SUFFIX.sub("", channel.strip()).strip()


def split_video_title(title: str, channel: str) -> tuple[str, str]:
    """('Artist - Song (Official Video)', channel) -> (artist, title)."""
    parts = _TITLE_SEPARATOR.split(title, maxsplit=1)
    if len(parts) == 2:
        return parts[0].strip(), parts[1].strip()
    return clean_channel(channel), title.strip()


def title_score(left: str, right: str) -> float:
    return fuzz.token_sort_ratio(clean_title(left), clean_title(right))


def artist_score(left: str, right: str) -> float:
    whole = fuzz.token_set_ratio(normalize(left), normalize(right))
    main_left = normalize(_ARTIST_SPLIT.split(left)[0])
    main_right = normalize(_ARTIST_SPLIT.split(right)[0])
    return max(whole, fuzz.ratio(main_left, main_right))


def best_match(
    title: str,
    artist: str,
    duration_ms: int | None,
    candidates: Iterable[Candidate],
    tolerance_ms: int,
) -> tuple[Candidate, Badge] | None:
    """Best candidate above the thresholds, or None: a search link beats a wrong song."""
    scored: list[tuple[float, Candidate, bool]] = []
    for candidate in candidates:
        by_title = title_score(title, candidate.title)
        by_artist = artist_score(artist, candidate.artist)
        both_durations = duration_ms is not None and candidate.duration_ms is not None
        gap = abs(duration_ms - candidate.duration_ms) if both_durations else None  # type: ignore[operator]
        if by_title < TITLE_THRESHOLD or by_artist < ARTIST_THRESHOLD:
            continue
        if gap is not None and gap > tolerance_ms:
            continue
        exact = (
            by_title >= EXACT_TITLE
            and by_artist >= EXACT_ARTIST
            and gap is not None
            and gap <= EXACT_DURATION_MS
        )
        scored.append((by_title + by_artist, candidate, exact))
    if not scored:
        return None
    _, candidate, exact = max(scored, key=lambda item: (item[0], item[2]))
    return candidate, "exact" if exact else "matched"
