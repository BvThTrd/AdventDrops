from collections.abc import AsyncIterator
from datetime import date, timedelta
from typing import Any

import httpx
import pytest
import respx
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Calendar, LearnedLink, ResolveCache, Track, utcnow
from app.resolver import safe_http
from app.resolver.learned import remember, song_keys, with_learned_links
from app.resolver.parse import parse_music_url
from app.resolver.safe_http import SafeHttp
from app.resolver.service import Resolver, resolve_for_creator
from app.resolver.types import SourceRef
from tests.resolver_helpers import FakeCatalog, next_data_page, public_dns

ISRC = "NLCK42507156"
VIDEO = "g3KzzN4VdZE"
DEEZER_ID = "3378487571"
SPOTIFY_ID = "1MeRcYL2woTrAcK0000aBc"
DUFFY_ID = "2DuFfYMeRcY0000000000x"


@pytest.fixture(autouse=True)
def no_throttle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(safe_http, "MIN_INTERVAL_SECONDS", {})
    monkeypatch.setattr(safe_http, "DEFAULT_INTERVAL_SECONDS", 0)


@pytest.fixture
async def http() -> AsyncIterator[SafeHttp]:
    async with httpx.AsyncClient() as client:
        yield SafeHttp(client, resolve=public_dns)


def exact(url: str, item_id: str, method: str = "name match") -> dict[str, str]:
    return {"url": url, "badge": "exact", "method": method, "id": item_id}


SEARCH = {
    "url": "https://open.spotify.com/search/L.zwo%20Mercy",
    "badge": "search",
    "method": "search",
}
FOUND_LINKS: dict[str, Any] = {
    "youtube_music": exact(f"https://music.youtube.com/watch?v={VIDEO}", VIDEO, "source"),
    "deezer": exact(f"https://www.deezer.com/track/{DEEZER_ID}", DEEZER_ID),
    "spotify": SEARCH,
}


async def add_song(
    db: AsyncSession,
    slug: str,
    links: dict[str, Any],
    *,
    title: str = "Mercy",
    artist: str = "L.zwo",
) -> Track:
    calendar = Calendar(
        slug=slug, title="Noel", from_name="John", start_date=date(2026, 12, 1), day_count=24
    )
    db.add(calendar)
    await db.flush()
    track = Track(
        calendar_id=calendar.id,
        day=None,
        source_url=f"https://music.youtube.com/watch?v={VIDEO}",
        source_platform="youtube_music",
        title=title,
        artist=artist,
        isrc=ISRC,
        duration_ms=282_000,
        links=links,
    )
    db.add(track)
    await db.commit()
    return track


def found_as(title: str, artist: str, duration_ms: int) -> ResolveCache:
    """The lookup's own answer for the pasted YouTube Music link."""
    payload = {"title": title, "artist": artist, "duration_ms": duration_ms, "links": {}}
    return ResolveCache(key=f"youtube_music:{VIDEO}", payload=payload, fetched_at=utcnow())


def spotify_page(title: str, artist: str, duration_ms: int) -> str:
    entity = {"name": title, "duration": duration_ms, "artists": [{"name": artist}]}
    return next_data_page({"props": {"pageProps": {"state": {"data": {"entity": entity}}}}})


def pasted(url: str) -> SourceRef:
    ref = parse_music_url(url, "ca")
    assert isinstance(ref, SourceRef)
    return ref


def test_song_keys_count_only_links_that_were_found_or_checked() -> None:
    links = {
        **FOUND_LINKS,
        "apple_music": exact("https://music.apple.com/ca/album/mercy/1?i=2", "2"),
        "youtube": {**exact("https://www.youtube.com/watch?v=x", "x"), "badge": "matched"},
        "tidal": exact("https://tidal.com/track/9", "9", "manual"),
        "soundcloud": exact("https://soundcloud.com/a/b", "a/b", "learned"),
        "amazon_music": exact("https://music.amazon.com/tracks/B0", "x" * 130),
    }
    assert song_keys(f" {ISRC.lower()} ", links) == [
        f"isrc:{ISRC}",
        f"youtube_music:{VIDEO}",
        f"deezer:{DEEZER_ID}",
        "apple_music:2",
        "soundcloud:a/b",
    ]
    assert song_keys(None, {"spotify": SEARCH}) == []


async def test_remembered_links_fill_only_search_links_and_the_latest_wins(
    db: AsyncSession,
) -> None:
    now = utcnow()
    db.add_all(
        [
            LearnedLink(
                key=f"isrc:{ISRC}",
                platform="spotify",
                url="https://open.spotify.com/track/0ld0ld0ld0ld0ld0ld0ld0",
                item_id="0ld0ld0ld0ld0ld0ld0ld0",
                learned_at=now - timedelta(days=1),
            ),
            LearnedLink(
                key=f"deezer:{DEEZER_ID}",
                platform="spotify",
                url=f"https://open.spotify.com/track/{SPOTIFY_ID}",
                item_id=SPOTIFY_ID,
                learned_at=now,
            ),
            LearnedLink(
                key=f"isrc:{ISRC}",
                platform="deezer",
                url="https://www.deezer.com/track/1",
                item_id="1",
                learned_at=now,
            ),
        ]
    )
    await db.commit()
    payload = {"isrc": ISRC, "links": {**FOUND_LINKS, "tidal": {**SEARCH, "url": "t"}}}
    filled = await with_learned_links(db, payload)
    assert filled["links"]["spotify"] == {
        "url": f"https://open.spotify.com/track/{SPOTIFY_ID}",
        "badge": "exact",
        "method": "learned",
        "id": SPOTIFY_ID,
    }
    # A found link stays, a platform nobody fixed stays a search, and the input is untouched.
    assert filled["links"]["deezer"] == FOUND_LINKS["deezer"]
    assert filled["links"]["tidal"]["badge"] == "search"
    assert payload["links"]["spotify"] == SEARCH
    unknown = {"isrc": None, "links": {"spotify": SEARCH}}
    assert await with_learned_links(db, unknown) is unknown


async def test_a_pasted_link_that_is_the_song_is_remembered_for_every_calendar(
    db: AsyncSession, http: SafeHttp
) -> None:
    track = await add_song(db, "mercy-a", dict(FOUND_LINKS))
    elsewhere = await add_song(db, "mercy-b", dict(FOUND_LINKS))
    hand_picked = await add_song(
        db,
        "mercy-c",
        {**FOUND_LINKS, "spotify": exact("https://open.spotify.com/track/x", "x", "manual")},
    )
    db.add(found_as("Mercy", "L.zwo", 282_000))
    await db.commit()
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock() as mock:
        mock.get(f"https://open.spotify.com/embed/track/{SPOTIFY_ID}").respond(
            text=spotify_page("Mercy", "L.zwo", 281_400)
        )
        learned = await remember(
            db, resolver, track, "spotify", pasted(f"https://open.spotify.com/track/{SPOTIFY_ID}")
        )
    assert learned
    rows = (await db.scalars(select(LearnedLink).order_by(LearnedLink.key))).all()
    assert [(row.key, row.platform, row.item_id) for row in rows] == [
        (f"deezer:{DEEZER_ID}", "spotify", SPOTIFY_ID),
        (f"isrc:{ISRC}", "spotify", SPOTIFY_ID),
        (f"youtube_music:{VIDEO}", "spotify", SPOTIFY_ID),
    ]
    await db.refresh(elsewhere)
    await db.refresh(hand_picked)
    # The same song elsewhere gets it at once; a link a creator picked by hand stays.
    assert elsewhere.links["spotify"]["method"] == "learned"
    assert hand_picked.links["spotify"]["url"] == "https://open.spotify.com/track/x"


async def test_a_link_to_another_song_is_never_remembered_even_after_a_title_edit(
    db: AsyncSession, http: SafeHttp
) -> None:
    # The creator renamed the song to match Duffy's "Mercy", then pasted Duffy's link: the check
    # still compares with L.zwo's song as the lookup found it.
    track = await add_song(db, "mercy-d", dict(FOUND_LINKS), title="Mercy", artist="Duffy")
    elsewhere = await add_song(db, "mercy-e", dict(FOUND_LINKS))
    db.add(found_as("Mercy", "L.zwo", 282_000))
    await db.commit()
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock() as mock:
        mock.get(f"https://open.spotify.com/embed/track/{DUFFY_ID}").respond(
            text=spotify_page("Mercy", "Duffy", 219_000)
        )
        # The Deezer entry is a second reference: L.zwo's length again, not Duffy's.
        mock.get(f"https://api.deezer.com/track/{DEEZER_ID}").respond(
            json={
                "id": int(DEEZER_ID),
                "title": "Mercy",
                "duration": 281,
                "artist": {"name": "L.zwo"},
            }
        )
        learned = await remember(
            db, resolver, track, "spotify", pasted(f"https://open.spotify.com/track/{DUFFY_ID}")
        )
    assert not learned
    assert (await db.scalars(select(LearnedLink))).all() == []
    await db.refresh(elsewhere)
    assert elsewhere.links["spotify"] == SEARCH


async def test_a_music_video_is_checked_against_the_songs_exact_catalog_entry(
    db: AsyncSession, http: SafeHttp
) -> None:
    # The video runs 20 seconds longer than the song; the Deezer entry has the song's own length.
    track = await add_song(db, "mercy-f", dict(FOUND_LINKS))
    db.add(found_as("Mercy (Official Video)", "L.zwo", 302_000))
    await db.commit()
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock() as mock:
        mock.get(f"https://open.spotify.com/embed/track/{SPOTIFY_ID}").respond(
            text=spotify_page("Mercy", "L.zwo", 281_400)
        )
        deezer = mock.get(f"https://api.deezer.com/track/{DEEZER_ID}").respond(
            json={
                "id": int(DEEZER_ID),
                "title": "Mercy",
                "duration": 281,
                "artist": {"name": "L.zwo"},
            }
        )
        learned = await remember(
            db, resolver, track, "spotify", pasted(f"https://open.spotify.com/track/{SPOTIFY_ID}")
        )
    assert learned
    assert deezer.called


async def test_the_next_lookup_of_the_song_gets_the_remembered_link(db: AsyncSession) -> None:
    db.add(
        ResolveCache(
            key=f"deezer:{DEEZER_ID}",
            payload={"isrc": ISRC, "links": {"deezer": FOUND_LINKS["deezer"], "spotify": SEARCH}},
            fetched_at=utcnow(),
        )
    )
    db.add(
        LearnedLink(
            key=f"isrc:{ISRC}",
            platform="spotify",
            url=f"https://open.spotify.com/track/{SPOTIFY_ID}",
            item_id=SPOTIFY_ID,
        )
    )
    await db.commit()
    async with httpx.AsyncClient() as client:
        resolver = Resolver(
            SafeHttp(client, resolve=public_dns), FakeCatalog(), itunes_country="ca"
        )
        with respx.mock() as mock:
            payload = await resolve_for_creator(
                db, resolver, f"https://www.deezer.com/track/{DEEZER_ID}", 1, daily_quota=1
            )
            assert not mock.calls
    assert payload["links"]["spotify"]["method"] == "learned"
    # The cache keeps the lookup's own answer, so a later correction still applies.
    cached = await db.get(ResolveCache, f"deezer:{DEEZER_ID}")
    assert cached is not None
    assert cached.payload["links"]["spotify"] == SEARCH
