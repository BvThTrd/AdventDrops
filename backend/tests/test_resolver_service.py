from collections.abc import AsyncIterator
from datetime import timedelta

import httpx
import pytest
import respx
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import CreatorSession, ResolveCache, utcnow
from app.resolver import safe_http
from app.resolver.links import embed_url, songlink_url
from app.resolver.safe_http import SafeHttp
from app.resolver.service import (
    ResolveError,
    Resolver,
    lookups_today,
    resolve_for_creator,
    safe_artwork,
)
from app.resolver.sources.ytmusic import ART_TRACK
from tests.resolver_helpers import FakeCatalog, candidate, public_dns

DEEZER_TRACK = {
    "id": 3135556,
    "title": "Harder, Better, Faster, Stronger",
    "isrc": "GBDUW0000059",
    "duration": 226,
    "artist": {"name": "Daft Punk"},
    "album": {"cover_xl": "https://cdn-images.dzcdn.net/images/cover/x/1000x1000.jpg"},
}
ITUNES_SONG = {
    "kind": "song",
    "trackId": 697195787,
    "trackName": "Harder Better Faster Stronger",
    "artistName": "Daft Punk",
    "trackTimeMillis": 224693,
    "trackViewUrl": "https://music.apple.com/ca/album/hbfs/697194953?i=697195787&uo=4",
}
CATALOG = FakeCatalog(
    results={
        "songs": [
            candidate(
                "youtube_music", "JhulBGMA7G4", "Harder, Better, Faster, Stronger", "Daft Punk", 227
            )
        ],
        "videos": [
            candidate(
                "youtube", "gAjR4_CbPpQ", "Harder, Better, Faster, Stronger", "Daft Punk", 223
            )
        ],
    }
)


@pytest.fixture(autouse=True)
def no_throttle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(safe_http, "MIN_INTERVAL_SECONDS", {})
    monkeypatch.setattr(safe_http, "DEFAULT_INTERVAL_SECONDS", 0)


@pytest.fixture
async def http() -> AsyncIterator[SafeHttp]:
    async with httpx.AsyncClient() as client:
        yield SafeHttp(client, resolve=public_dns)


def mock_platforms(mock: respx.MockRouter, itunes_status: int = 200) -> None:
    mock.get("https://api.deezer.com/track/3135556").respond(json=DEEZER_TRACK)
    mock.get("https://itunes.apple.com/search").respond(
        itunes_status, json={"results": [ITUNES_SONG]}
    )


async def test_a_deezer_link_fans_out_to_every_platform(http: SafeHttp) -> None:
    resolver = Resolver(http, CATALOG, itunes_country="ca")
    with respx.mock() as mock:
        mock_platforms(mock)
        resolved = await resolver.resolve_url("https://www.deezer.com/fr/track/3135556")
    badges = {platform: link.badge for platform, link in resolved.links.items()}
    assert badges == {
        "deezer": "exact",
        "apple_music": "exact",
        "youtube_music": "exact",
        "youtube": "matched",
        "spotify": "search",
        "soundcloud": "search",
        "tidal": "search",
        "amazon_music": "search",
    }
    assert resolved.isrc == "GBDUW0000059"
    assert resolved.links["apple_music"].url.endswith("697194953?i=697195787")
    assert resolved.links["spotify"].url == (
        "https://open.spotify.com/search/Daft%20Punk%20Harder%2C%20Better%2C%20Faster%2C%20Stronger"
    )
    payload = resolved.to_payload()
    assert embed_url("deezer", payload["links"]["deezer"]) == (
        "https://widget.deezer.com/widget/dark/track/3135556"
    )
    assert embed_url("spotify", payload["links"]["spotify"]) is None
    assert songlink_url(payload["links"]) == "https://song.link/d/3135556"


async def test_a_broken_platform_only_costs_its_own_link(http: SafeHttp) -> None:
    resolver = Resolver(http, FakeCatalog(broken=True), itunes_country="ca")
    with respx.mock() as mock:
        mock_platforms(mock, itunes_status=503)
        resolved = await resolver.resolve_url("https://www.deezer.com/track/3135556")
    assert resolved.links["deezer"].badge == "exact"
    for platform in ("apple_music", "youtube_music", "youtube"):
        assert resolved.links[platform].badge == "search"


async def test_youtube_art_tracks_look_for_the_official_video(http: SafeHttp) -> None:
    song = candidate("youtube", "JhulBGMA7G4", "Harder, Better, Faster, Stronger", "Daft Punk", 227)
    catalog = FakeCatalog(songs={"JhulBGMA7G4": (song, ART_TRACK)}, results=CATALOG.results)
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": [DEEZER_TRACK]})
        mock_platforms(mock)
        resolved = await resolver.resolve_url("https://music.youtube.com/watch?v=JhulBGMA7G4")
    assert resolved.links["youtube_music"].method == "source"
    assert resolved.links["youtube"].id == "gAjR4_CbPpQ"


async def test_an_official_video_reuses_its_id_on_youtube_music(http: SafeHttp) -> None:
    video = candidate("youtube", "dQw4w9WgXcQ", "Never Gonna Give You Up", "Rick Astley", 213)
    catalog = FakeCatalog(songs={"dQw4w9WgXcQ": (video, "MUSIC_VIDEO_TYPE_OMV")})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock() as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": []})
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        resolved = await resolver.resolve_url("https://youtu.be/dQw4w9WgXcQ")
    assert resolved.links["youtube_music"].url == "https://music.youtube.com/watch?v=dQw4w9WgXcQ"
    assert resolved.links["youtube_music"].method == "same video"


async def test_errors_are_explicit(http: SafeHttp) -> None:
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with pytest.raises(ResolveError) as unsupported:
        await resolver.resolve_url("https://music.amazon.com/tracks/B00ZWDOTGW")
    assert unsupported.value.code == "amazon_source"
    with respx.mock() as mock:
        mock.get("https://api.deezer.com/track/1").respond(json={"error": {"code": 800}})
        with pytest.raises(ResolveError) as missing:
            await resolver.resolve_url("https://www.deezer.com/track/1")
    assert missing.value.code == "not_found"


def test_artwork_must_come_from_known_cdns() -> None:
    assert safe_artwork("https://i.scdn.co/image/abc") == "https://i.scdn.co/image/abc"
    assert safe_artwork("https://resources.tidal.com/x.jpg") == "https://resources.tidal.com/x.jpg"
    assert safe_artwork("http://i.scdn.co/image/abc") is None
    assert safe_artwork("https://evil.example/scdn.co.png") is None
    assert safe_artwork("https://scdn.co.evil.example/x.png") is None


async def test_cache_and_daily_quota(db: AsyncSession, http: SafeHttp) -> None:
    now = utcnow()
    session = CreatorSession(id_hash="h" * 64, expires_at=now + timedelta(days=1))
    db.add(session)
    db.add(ResolveCache(key="deezer:42", payload={"title": "cached"}, fetched_at=now))
    await db.commit()
    resolver = Resolver(http, CATALOG, itunes_country="ca")

    with respx.mock() as mock:
        cached = await resolve_for_creator(
            db, resolver, "https://www.deezer.com/track/42", session.id, daily_quota=1
        )
        assert cached == {"title": "cached"}
        assert not mock.calls
    assert await lookups_today(db, session.id) == 0

    with respx.mock() as mock:
        mock_platforms(mock)
        fresh = await resolve_for_creator(
            db, resolver, "https://www.deezer.com/track/3135556", session.id, daily_quota=1
        )
    assert fresh["title"] == "Harder, Better, Faster, Stronger"
    assert await lookups_today(db, session.id) == 1
    assert await db.get(ResolveCache, "deezer:3135556") is not None

    with pytest.raises(ResolveError) as over:
        await resolve_for_creator(
            db, resolver, "https://www.deezer.com/track/7", session.id, daily_quota=1
        )
    assert over.value.code == "quota"
