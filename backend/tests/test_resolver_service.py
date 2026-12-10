import logging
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
    RESOLVER_CHANGED_AT,
    ResolveError,
    Resolver,
    lookups_today,
    resolve_for_creator,
    safe_artwork,
    upgraded_links,
)
from app.resolver.sources import listenbrainz, musicbrainz
from app.resolver.sources.spotify_api import SpotifyApi
from app.resolver.sources.ytmusic import ART_TRACK
from tests.resolver_helpers import (
    FakeCatalog,
    candidate,
    next_data_page,
    public_dns,
    track_list_page,
)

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


MARIAH_DEEZER = {
    "id": 62710442,
    "title": "All I Want for Christmas Is You",
    "isrc": "USSM19400325",
    "duration": 241,
    "artist": {"name": "Mariah Carey"},
    "album": {"title": "Merry Christmas"},
}
MARIAH_SPOTIFY = "0bYg9bo50gSsH3LtXe2SQn"
MARIAH_VIDEO = candidate(
    "youtube",
    "aAkMkVFwAoo",
    "All I Want for Christmas Is You (Make My Wish Come True Edition)",
    "Mariah Carey",
    243,
)

# AEREA's "Monsters" (June 2025): ListenBrainz has no Spotify id for it yet.
AEREA_SONG = candidate("youtube", "4nkzrB1_Boo", "Monsters", "AEREA", 172)
AEREA_LINK = "https://music.youtube.com/watch?v=4nkzrB1_Boo&si=sOqLlqO56gGNqiPQ&drli=1"
AEREA_DEEZER = {
    "id": 3412452521,
    "title": "Monsters",
    "isrc": "DEUM72504351",
    "duration": 172,
    "artist": {"id": 9512854, "name": "Aerea"},
    "album": {"title": "Monsters"},
}
AEREA_MBID = "874b75f5-f4ce-415b-9dd9-a07414c7dbe4"
AEREA_ARTIST = "34ut5kAp6DfnW79Dp3P4CA"
AEREA_MONSTERS = "09YIQFg8QleQknfduk71HE"
AEREA_NEWEST = ("33cwanZqoTSRn0k4tSYkrF", "All this softness", "AEREA", 206896)


def spotify_embed(title: str, artist: str, duration_ms: int) -> str:
    entity = {"name": title, "duration": duration_ms, "artists": [{"name": artist}]}
    return next_data_page({"props": {"pageProps": {"state": {"data": {"entity": entity}}}}})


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


async def test_a_broken_platform_only_costs_its_own_link(
    http: SafeHttp, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.WARNING, logger="app.resolver")
    resolver = Resolver(http, FakeCatalog(broken=True), itunes_country="ca")
    with respx.mock() as mock:
        mock_platforms(mock, itunes_status=503)
        resolved = await resolver.resolve_url("https://www.deezer.com/track/3135556")
    assert resolved.links["deezer"].badge == "exact"
    for platform in ("apple_music", "youtube_music", "youtube"):
        assert resolved.links[platform].badge == "search"
    # The log names the source, the error and the status the service answered.
    assert "source=apple_music error=BlockedRequest status=503" in caplog.text
    assert "source=youtube_music error=RuntimeError status=-" in caplog.text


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


async def test_spotify_comes_through_listenbrainz_and_its_embed_page(http: SafeHttp) -> None:
    # A music video pasted from YouTube Music: Deezer's entry anchors the Spotify lookup.
    catalog = FakeCatalog(songs={"aAkMkVFwAoo": (MARIAH_VIDEO, "MUSIC_VIDEO_TYPE_OMV")})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": [MARIAH_DEEZER]})
        mock.get("https://api.deezer.com/track/62710442").respond(json=MARIAH_DEEZER)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        lookup = mock.get(listenbrainz.SPOTIFY_IDS).respond(
            json=[{"spotify_track_ids": [MARIAH_SPOTIFY]}]
        )
        mock.get(f"https://open.spotify.com/embed/track/{MARIAH_SPOTIFY}").respond(
            text=spotify_embed("All I Want for Christmas Is You", "Mariah Carey", 241106)
        )
        resolved = await resolver.resolve_url("https://music.youtube.com/watch?v=aAkMkVFwAoo")
    spotify = resolved.links["spotify"]
    assert (spotify.url, spotify.badge, spotify.method) == (
        f"https://open.spotify.com/track/{MARIAH_SPOTIFY}",
        "exact",
        "listenbrainz",
    )
    params = lookup.calls[0].request.url.params
    assert (params["artist_name"], params["track_name"], params["release_name"]) == (
        "Mariah Carey",
        "All I Want for Christmas Is You",
        "Merry Christmas",
    )
    # The video's "Edition" and its two extra seconds no longer cost it the Deezer match.
    assert resolved.links["deezer"].id == "62710442"


async def test_a_loose_catalog_match_leaves_spotify_to_the_video_itself(http: SafeHttp) -> None:
    # The official video runs 4:38 like one Spotify edit; Deezer only has the 4:24 single.
    video = candidate("youtube", "E8gmARGvPlI", "Last Christmas", "Wham!", 278)
    single = {
        "id": 1036586,
        "title": "Last Christmas",
        "duration": 264,
        "artist": {"name": "Wham!"},
        "album": {"title": "LAST CHRISTMAS"},
    }
    catalog = FakeCatalog(songs={"E8gmARGvPlI": (video, "MUSIC_VIDEO_TYPE_OMV")})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": [single]})
        mock.get("https://api.deezer.com/track/1036586").respond(json=single)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        lookup = mock.get(listenbrainz.SPOTIFY_IDS).respond(
            json=[{"spotify_track_ids": ["78C9Yh6qKvOE5HyTSGA3Fi"]}]
        )
        mock.get("https://open.spotify.com/embed/track/78C9Yh6qKvOE5HyTSGA3Fi").respond(
            text=spotify_embed("Last Christmas", "Wham!", 278378)
        )
        resolved = await resolver.resolve_url("https://www.youtube.com/watch?v=E8gmARGvPlI")
    assert resolved.links["deezer"].badge == "matched"
    assert lookup.calls[0].request.url.params["release_name"] == ""
    assert resolved.links["spotify"].badge == "exact"


async def test_spotify_never_takes_a_track_its_embed_page_contradicts(http: SafeHttp) -> None:
    resolver = Resolver(http, CATALOG, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock_platforms(mock)
        lookup = mock.get(listenbrainz.SPOTIFY_IDS).respond(
            json=[{"spotify_track_ids": [MARIAH_SPOTIFY]}]
        )
        embed = mock.get(f"https://open.spotify.com/embed/track/{MARIAH_SPOTIFY}").respond(
            text=spotify_embed("Harder, Better, Faster, Stronger", "The Karaoke Channel", 226000)
        )
        resolved = await resolver.resolve_url("https://www.deezer.com/track/3135556")
    # The one track the mapping names is a karaoke cover: its embed page says so, so it is refused.
    assert lookup.call_count == 1
    assert embed.called
    assert resolved.links["spotify"].badge == "search"


async def test_spotify_retries_without_the_album_then_stays_a_search_when_down(
    http: SafeHttp,
) -> None:
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/track/62710442").respond(json=MARIAH_DEEZER)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        lookup = mock.get(listenbrainz.SPOTIFY_IDS)
        lookup.side_effect = [
            httpx.Response(200, json=[{"spotify_track_ids": []}]),
            httpx.Response(200, json=[{"spotify_track_ids": [MARIAH_SPOTIFY]}]),
        ]
        mock.get(f"https://open.spotify.com/embed/track/{MARIAH_SPOTIFY}").respond(
            text=spotify_embed("All I Want for Christmas Is You", "Mariah Carey", 241106)
        )
        found = await resolver.resolve_url("https://www.deezer.com/track/62710442")
        lookup.side_effect = None
        lookup.respond(503)
        down = await resolver.resolve_url("https://www.deezer.com/track/62710442")
    assert [call.request.url.params["release_name"] for call in lookup.calls[:2]] == [
        "Merry Christmas",
        "",
    ]
    assert found.links["spotify"].badge == "exact"
    assert down.links["spotify"].badge == "search"
    assert down.links["deezer"].badge == "exact"


async def test_a_pasted_spotify_link_is_not_looked_up_again(http: SafeHttp) -> None:
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get(f"https://open.spotify.com/embed/track/{MARIAH_SPOTIFY}").respond(
            text=spotify_embed("All I Want for Christmas Is You", "Mariah Carey", 241106)
        )
        mock.get("https://api.deezer.com/search").respond(json={"data": []})
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        lookup = mock.get(listenbrainz.SPOTIFY_IDS)
        resolved = await resolver.resolve_url(f"https://open.spotify.com/track/{MARIAH_SPOTIFY}")
    assert resolved.links["spotify"].method == "source"
    assert not lookup.called


async def test_with_a_spotify_key_the_isrc_finds_even_a_new_release(http: SafeHttp) -> None:
    # AEREA's "Monsters" (June 2025) is too new for ListenBrainz; Spotify's search knows its ISRC.
    song = AEREA_SONG
    deezer_track = AEREA_DEEZER
    spotify_track = {
        "id": "1a2B3c4D5e6F7g8H9i0J1k",
        "name": "Monsters",
        "duration_ms": 172413,
        "artists": [{"name": "AEREA"}],
        "external_ids": {"isrc": "DEUM72504351"},
        "album": {"name": "Monsters", "images": []},
    }
    catalog = FakeCatalog(songs={"4nkzrB1_Boo": (song, ART_TRACK)})
    resolver = Resolver(
        http, catalog, itunes_country="ca", spotify_api=SpotifyApi("client", "secret")
    )
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": [deezer_track]})
        mock.get("https://api.deezer.com/track/3412452521").respond(json=deezer_track)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        mock.post("https://accounts.spotify.com/api/token").respond(
            json={"access_token": "t", "expires_in": 3600}
        )
        search = mock.get("https://api.spotify.com/v1/search").respond(
            json={"tracks": {"items": [spotify_track]}}
        )
        mapped = mock.get(listenbrainz.SPOTIFY_IDS)
        resolved = await resolver.resolve_url(
            "https://music.youtube.com/watch?v=4nkzrB1_Boo&si=sOqLlqO56gGNqiPQ&drli=1"
        )
    spotify = resolved.links["spotify"]
    assert (spotify.badge, spotify.method, spotify.id) == (
        "exact",
        "spotify api",
        "1a2B3c4D5e6F7g8H9i0J1k",
    )
    assert search.calls[0].request.url.params["q"] == "isrc:DEUM72504351"
    assert not mapped.called


async def test_a_spotify_key_that_fails_falls_back_to_listenbrainz(http: SafeHttp) -> None:
    resolver = Resolver(
        http, FakeCatalog(), itunes_country="ca", spotify_api=SpotifyApi("client", "wrong")
    )
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/track/62710442").respond(json=MARIAH_DEEZER)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        mock.post("https://accounts.spotify.com/api/token").respond(
            400, json={"error": "invalid_client"}
        )
        mock.get(listenbrainz.SPOTIFY_IDS).respond(json=[{"spotify_track_ids": [MARIAH_SPOTIFY]}])
        mock.get(f"https://open.spotify.com/embed/track/{MARIAH_SPOTIFY}").respond(
            text=spotify_embed("All I Want for Christmas Is You", "Mariah Carey", 241106)
        )
        resolved = await resolver.resolve_url("https://www.deezer.com/track/62710442")
    assert (resolved.links["spotify"].badge, resolved.links["spotify"].method) == (
        "exact",
        "listenbrainz",
    )


def mock_aerea_without_listenbrainz(mock: respx.MockRouter) -> None:
    mock.get("https://api.deezer.com/search").respond(json={"data": [AEREA_DEEZER]})
    mock.get("https://api.deezer.com/track/3412452521").respond(json=AEREA_DEEZER)
    mock.get("https://itunes.apple.com/search").respond(json={"results": []})
    mock.get(listenbrainz.SPOTIFY_IDS).respond(json=[{"spotify_track_ids": []}])
    mock.get(f"{musicbrainz.API}/url").respond(
        json={"relations": [{"target-type": "artist", "artist": {"id": AEREA_MBID}}]}
    )
    mock.get(f"{musicbrainz.API}/artist/{AEREA_MBID}").respond(
        json={
            "relations": [{"url": {"resource": f"https://open.spotify.com/artist/{AEREA_ARTIST}"}}]
        }
    )


async def test_a_song_too_new_for_listenbrainz_is_found_on_its_artists_spotify_page(
    http: SafeHttp,
) -> None:
    catalog = FakeCatalog(songs={"4nkzrB1_Boo": (AEREA_SONG, ART_TRACK)})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock_aerea_without_listenbrainz(mock)
        top = mock.get(f"https://open.spotify.com/embed/artist/{AEREA_ARTIST}").respond(
            text=track_list_page([AEREA_NEWEST, (AEREA_MONSTERS, "Monsters", "AEREA", 172400)])
        )
        resolved = await resolver.resolve_url(AEREA_LINK)
    spotify = resolved.links["spotify"]
    assert (spotify.url, spotify.badge, spotify.method) == (
        f"https://open.spotify.com/track/{AEREA_MONSTERS}",
        "exact",
        "spotify artist",
    )
    # MusicBrainz is asked about the artist of the exact Deezer match.
    assert resolved.links["deezer"].badge == "exact"
    assert top.called


async def test_another_edit_among_the_top_tracks_is_never_taken(http: SafeHttp) -> None:
    # The artist's page only has the extended mix, a minute and a half longer: not this song.
    extended = ("5Xq1lKj0vB2c3D4e5F6g7H", "Monsters (Extended Mix)", "AEREA", 263000)
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock_aerea_without_listenbrainz(mock)
        top = mock.get(f"https://open.spotify.com/embed/artist/{AEREA_ARTIST}").respond(
            text=track_list_page([AEREA_NEWEST, extended])
        )
        resolved = await resolver.resolve_url("https://www.deezer.com/track/3412452521")
    assert top.called
    assert resolved.links["spotify"].badge == "search"


async def test_an_artist_unknown_to_musicbrainz_keeps_a_spotify_search_link(
    http: SafeHttp,
) -> None:
    resolver = Resolver(http, FakeCatalog(), itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock_aerea_without_listenbrainz(mock)
        mock.get(f"{musicbrainz.API}/url").respond(404, json={"error": "Not Found"})
        # The name search only finds another artist, whose name is not the same.
        search = mock.get(f"{musicbrainz.API}/artist").respond(
            json={"artists": [{"id": AEREA_MBID, "name": "Aerea Negrot"}]}
        )
        embed = mock.get(f"https://open.spotify.com/embed/artist/{AEREA_ARTIST}")
        resolved = await resolver.resolve_url("https://www.deezer.com/track/3412452521")
    assert resolved.links["spotify"].badge == "search"
    assert search.called
    assert not embed.called


async def test_an_artist_musicbrainz_knows_without_its_deezer_page_is_found_by_name(
    http: SafeHttp,
) -> None:
    # mischluft's "Dancing People Know" (November 2026): MusicBrainz has the artist and their
    # Spotify page, but not their Deezer page.
    song = candidate("youtube", "L4AXQsGRnaA", "Dancing People Know", "mischluft", 196)
    deezer_track = {
        "id": 4368124521,
        "title": "Dancing People Know",
        "isrc": "USA2P2679058",
        "duration": 196,
        "artist": {"id": 164263457, "name": "mischluft"},
        "album": {"title": "CLOSER2YOU"},
    }
    mbid, spotify_artist = "2a5813d4-03b8-4b14-871b-e1f5866ce31f", "6IPWduBm255hSxmAcNoHjF"
    catalog = FakeCatalog(songs={"L4AXQsGRnaA": (song, ART_TRACK)})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": [deezer_track]})
        mock.get("https://api.deezer.com/track/4368124521").respond(json=deezer_track)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        mock.get(listenbrainz.SPOTIFY_IDS).respond(json=[{"spotify_track_ids": []}])
        by_deezer = mock.get(f"{musicbrainz.API}/url").respond(404, json={"error": "Not Found"})
        by_name = mock.get(f"{musicbrainz.API}/artist").respond(
            json={"artists": [{"id": mbid, "name": "mischluft", "score": 100}]}
        )
        mock.get(f"{musicbrainz.API}/artist/{mbid}").respond(
            json={
                "relations": [
                    {"url": {"resource": f"https://open.spotify.com/artist/{spotify_artist}"}}
                ]
            }
        )
        mock.get(f"https://open.spotify.com/embed/artist/{spotify_artist}").respond(
            text=track_list_page(
                [
                    ("4PFkJXTUZVEsKIZ01n4rev", "Call Me Babe", "mischluft", 164121),
                    ("2NlwDCQi2GlEUmsDASr5yX", "Dancing People Know", "mischluft", 196008),
                ]
            )
        )
        resolved = await resolver.resolve_url(
            "https://music.youtube.com/watch?v=L4AXQsGRnaA&si=Eub8JhxF3ndp8nqJ&drli=1"
        )
    spotify = resolved.links["spotify"]
    assert (spotify.url, spotify.badge, spotify.method) == (
        "https://open.spotify.com/track/2NlwDCQi2GlEUmsDASr5yX",
        "exact",
        "spotify artist",
    )
    assert by_deezer.calls[0].request.url.params["resource"] == (
        "https://www.deezer.com/artist/164263457"
    )
    assert by_name.calls[0].request.url.params["query"] == 'artist:"mischluft"'


def linked_to_spotify(spotify_artist: str) -> dict[str, object]:
    return {
        "relations": [{"url": {"resource": f"https://open.spotify.com/artist/{spotify_artist}"}}]
    }


async def test_a_song_missing_from_the_main_artists_ten_is_found_through_a_featured_artist(
    http: SafeHttp,
) -> None:
    # L.zwo's "Magnet" (feat. jasper.wav, April 2026) is not among L.zwo's ten most played
    # tracks on Spotify, but it is among jasper.wav's.
    song = candidate("youtube", "ZYNEW2-CG7s", "Magnet", "L.zwo", 162)
    deezer_track = {
        "id": 3924280051,
        "title": "Magnet",
        "isrc": "DEUM72602127",
        "duration": 161,
        "artist": {"id": 55373992, "name": "L.zwo"},
        "album": {"title": "Magnet"},
        "contributors": [
            {"id": 55373992, "name": "L.zwo", "role": "Main"},
            {"id": 388599471, "name": "jasper.wav", "role": "Featured"},
        ],
    }
    lzwo_mbid, lzwo_spotify = "0dd36c01-6e0e-4b3d-80f0-69dd013b8559", "2DDqcRRVt2xLxMYHD7FQk1"
    jasper_mbid, jasper_spotify = "b42bbf37-f97a-4447-a799-e083a16cd7c3", "69H3w1KragVQijsuYudCor"
    catalog = FakeCatalog(songs={"ZYNEW2-CG7s": (song, ART_TRACK)})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": [deezer_track]})
        mock.get("https://api.deezer.com/track/3924280051").respond(json=deezer_track)
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        mock.get(listenbrainz.SPOTIFY_IDS).respond(json=[{"spotify_track_ids": []}])
        # L.zwo: MusicBrainz lacks their Deezer page and finds them by name.
        mock.get(
            f"{musicbrainz.API}/url",
            params__contains={"resource": "https://www.deezer.com/artist/55373992"},
        ).respond(404, json={"error": "Not Found"})
        mock.get(f"{musicbrainz.API}/artist").respond(
            json={"artists": [{"id": lzwo_mbid, "name": "L.zwo"}]}
        )
        mock.get(f"{musicbrainz.API}/artist/{lzwo_mbid}").respond(
            json=linked_to_spotify(lzwo_spotify)
        )
        # jasper.wav: MusicBrainz has their Deezer page.
        mock.get(
            f"{musicbrainz.API}/url",
            params__contains={"resource": "https://www.deezer.com/artist/388599471"},
        ).respond(json={"relations": [{"artist": {"id": jasper_mbid}}]})
        mock.get(f"{musicbrainz.API}/artist/{jasper_mbid}").respond(
            json=linked_to_spotify(jasper_spotify)
        )
        main_ten = mock.get(f"https://open.spotify.com/embed/artist/{lzwo_spotify}").respond(
            text=track_list_page([("6qDiT0tIyIi6lt4CFkkTNg", "Lonely Boy", "L.zwo", 203142)])
        )
        featured_ten = mock.get(f"https://open.spotify.com/embed/artist/{jasper_spotify}").respond(
            text=track_list_page(
                [("4QvyXF0fLkBSOPVFkUfRtj", "Magnet", f"L.zwo,{chr(0xA0)}jasper.wav", 161709)]
            )
        )
        resolved = await resolver.resolve_url(
            "https://music.youtube.com/watch?v=ZYNEW2-CG7s&si=e-afikcpwqKPcdvw&drli=1"
        )
    spotify = resolved.links["spotify"]
    assert (spotify.url, spotify.badge, spotify.method) == (
        "https://open.spotify.com/track/4QvyXF0fLkBSOPVFkUfRtj",
        "exact",
        "spotify artist",
    )
    # The main artist's ten were looked at first.
    assert main_ten.called
    assert featured_ten.called


async def test_a_video_without_an_exact_catalog_match_never_asks_musicbrainz(
    http: SafeHttp,
) -> None:
    # No exact Deezer or Apple Music entry: the artist's name is not trusted enough to search.
    video = candidate("youtube", "Zz9Zz9Zz9Zz", "Some Live Cover", "A Channel", 300)
    catalog = FakeCatalog(songs={"Zz9Zz9Zz9Zz": (video, "MUSIC_VIDEO_TYPE_UGC")})
    resolver = Resolver(http, catalog, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://api.deezer.com/search").respond(json={"data": []})
        mock.get("https://itunes.apple.com/search").respond(json={"results": []})
        mock.get(listenbrainz.SPOTIFY_IDS).respond(json=[{"spotify_track_ids": []}])
        asked = mock.get(url__startswith=musicbrainz.API)
        resolved = await resolver.resolve_url("https://www.youtube.com/watch?v=Zz9Zz9Zz9Zz")
    assert resolved.links["spotify"].badge == "search"
    assert not asked.called


def test_relinking_only_replaces_search_links() -> None:
    stored = {
        "spotify": {"url": "https://open.spotify.com/search/x", "badge": "search"},
        "deezer": {"url": "https://www.deezer.com/track/1", "badge": "exact", "method": "creator"},
        "tidal": {"url": "https://listen.tidal.com/search?q=x", "badge": "search"},
    }
    fresh = {
        "spotify": {"url": "https://open.spotify.com/track/2", "badge": "exact"},
        "deezer": {"url": "https://www.deezer.com/track/9", "badge": "exact"},
        "tidal": {"url": "https://listen.tidal.com/search?q=y", "badge": "search"},
    }
    links, found = upgraded_links(stored, fresh)
    assert found == ["spotify"]
    assert links["spotify"]["url"] == "https://open.spotify.com/track/2"
    assert links["deezer"] == stored["deezer"]
    assert links["tidal"] == stored["tidal"]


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


async def test_links_cached_before_the_resolver_improved_are_looked_up_again(
    db: AsyncSession, http: SafeHttp
) -> None:
    session = CreatorSession(id_hash="s" * 64, expires_at=utcnow() + timedelta(days=1))
    db.add(session)
    stale = RESOLVER_CHANGED_AT - timedelta(hours=1)
    db.add(ResolveCache(key="deezer:3135556", payload={"title": "stale"}, fetched_at=stale))
    await db.commit()
    resolver = Resolver(http, CATALOG, itunes_country="ca")
    with respx.mock(assert_all_called=False) as mock:
        mock_platforms(mock)
        fresh = await resolve_for_creator(
            db, resolver, "https://www.deezer.com/track/3135556", session.id, daily_quota=5
        )
    assert fresh["title"] == "Harder, Better, Faster, Stronger"


def test_health_problems_names_failed_songs_and_silent_platforms() -> None:
    from app.resolver.health import SEARCHED_PLATFORMS, health_problems

    healthy = {
        "songs": [{"url": "u", "ok": True, "badges": {}}],
        "platforms": {platform: {"found": 1, "of": 1} for platform in SEARCHED_PLATFORMS},
    }
    assert health_problems(healthy) == []
    broken = {
        "songs": [{"url": "https://x/1", "ok": False, "error": "not_found", "badges": {}}],
        "platforms": {
            **healthy["platforms"],
            "spotify": {"found": 0, "of": 1},
            "soundcloud": {"found": 0, "of": 1},
        },
    }
    assert health_problems(broken) == [
        "https://x/1 failed (not_found)",
        "spotify found none of the test songs",
    ]
