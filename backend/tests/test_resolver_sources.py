import base64
import logging
from collections.abc import AsyncIterator

import httpx
import pytest
import respx

from app.resolver import safe_http
from app.resolver.safe_http import SafeHttp
from app.resolver.sources import (
    deezer,
    itunes,
    listenbrainz,
    musicbrainz,
    oembed,
    page_meta,
    songlink_page,
    spotify_api,
    spotify_meta,
)
from app.resolver.types import SourceRef
from tests.resolver_helpers import meta_page, next_data_page, public_dns, track_list_page

SPOTIFY_ID = "4cOdK2wGLETKBW3PvgPWqT"
DOT = chr(0xB7)
NO_BREAK = chr(0xA0)
AEREA_MBID = "874b75f5-f4ce-415b-9dd9-a07414c7dbe4"
AEREA_SPOTIFY = "34ut5kAp6DfnW79Dp3P4CA"
DEEZER_TRACK = {
    "id": 3135556,
    "title": "Harder, Better, Faster, Stronger",
    "isrc": "GBDUW0000059",
    "duration": 226,
    "artist": {"name": "Daft Punk"},
    "album": {"cover_xl": "https://cdn-images.dzcdn.net/images/cover/x/1000x1000.jpg"},
}


@pytest.fixture(autouse=True)
def no_throttle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(safe_http, "MIN_INTERVAL_SECONDS", {})
    monkeypatch.setattr(safe_http, "DEFAULT_INTERVAL_SECONDS", 0)


@pytest.fixture
async def http() -> AsyncIterator[SafeHttp]:
    async with httpx.AsyncClient() as client:
        yield SafeHttp(client, resolve=public_dns)


async def test_deezer_track_and_missing_track(http: SafeHttp) -> None:
    with respx.mock() as mock:
        mock.get("https://api.deezer.com/track/3135556").respond(json=DEEZER_TRACK)
        mock.get("https://api.deezer.com/track/9").respond(json={"error": {"code": 800}})
        found = await deezer.track(http, "3135556")
        assert found is not None
        assert (found.title, found.artist, found.duration_ms, found.isrc) == (
            "Harder, Better, Faster, Stronger",
            "Daft Punk",
            226_000,
            "GBDUW0000059",
        )
        assert await deezer.track(http, "9") is None


async def test_deezer_track_names_its_featured_artists(http: SafeHttp) -> None:
    magnet = {
        "id": 3924280051,
        "title": "Magnet",
        "duration": 161,
        "artist": {"id": 55373992, "name": "L.zwo"},
        "contributors": [
            {"id": 55373992, "name": "L.zwo", "role": "Main"},
            {"id": 388599471, "name": "jasper.wav", "role": "Featured"},
            {"id": 388599471, "name": "jasper.wav", "role": "Featured"},
            {"id": "x", "name": "Not an id"},
            {"id": 7, "name": "  "},
        ],
    }
    with respx.mock() as mock:
        mock.get("https://api.deezer.com/track/3924280051").respond(json=magnet)
        found = await deezer.track(http, "3924280051")
    assert found is not None
    assert (found.artist, found.artist_id) == ("L.zwo", "55373992")
    # The main artist is not repeated, and only real entries count.
    assert found.featured == (("jasper.wav", "388599471"),)


async def test_deezer_search_falls_back_to_a_plain_query(http: SafeHttp) -> None:
    with respx.mock() as mock:
        route = mock.get("https://api.deezer.com/search").mock(
            side_effect=[
                httpx.Response(200, json={"data": []}),
                httpx.Response(200, json={"data": [DEEZER_TRACK]}),
            ]
        )
        results = await deezer.search(http, 'Harder "Better"', "Daft Punk")
        assert [result.id for result in results] == ["3135556"]
        first_query = route.calls[0].request.url.params["q"]
        assert first_query == 'artist:"Daft Punk" track:"Harder Better"'


async def test_itunes_lookup_cleans_urls_and_artwork(http: SafeHttp) -> None:
    item = {
        "kind": "song",
        "trackId": 697195787,
        "trackName": "Harder Better Faster Stronger",
        "artistName": "Daft Punk",
        "trackTimeMillis": 224693,
        "artworkUrl100": "https://is1-ssl.mzstatic.com/image/thumb/x/100x100bb.jpg",
        "trackViewUrl": "https://music.apple.com/ca/album/hbfs/697194953?i=697195787&uo=4",
    }
    with respx.mock() as mock:
        mock.get("https://itunes.apple.com/lookup").respond(json={"results": [item]})
        found = await itunes.lookup(http, "697195787", "ca")
    assert found is not None
    assert found.url == "https://music.apple.com/ca/album/hbfs/697194953?i=697195787"
    assert found.artwork_url == "https://is1-ssl.mzstatic.com/image/thumb/x/600x600bb.jpg"


async def test_listenbrainz_names_spotify_tracks_for_a_song(http: SafeHttp) -> None:
    rows = [
        {
            "artist_name": "Daft Punk",
            "track_name": "Harder, Better, Faster, Stronger",
            "spotify_track_ids": [SPOTIFY_ID, "not-an-id", SPOTIFY_ID, "5W3cjX2J3tjhG8zb6u0qHn"],
        }
    ]
    with respx.mock() as mock:
        route = mock.get(listenbrainz.SPOTIFY_IDS).respond(json=rows)
        ids = await listenbrainz.spotify_ids(
            http, "Daft Punk", "Harder, Better, Faster, Stronger", "Discovery"
        )
        mock.get(listenbrainz.SPOTIFY_IDS).respond(json={"error": "unexpected"})
        nothing = await listenbrainz.spotify_ids(http, "Nobody", "Nothing")
    assert ids == [SPOTIFY_ID, "5W3cjX2J3tjhG8zb6u0qHn"]
    assert route.calls[0].request.url.params["release_name"] == "Discovery"
    assert nothing == []


SPOTIFY_TRACK = {
    "id": "0bYg9bo50gSsH3LtXe2SQn",
    "name": "All I Want for Christmas Is You",
    "duration_ms": 241106,
    "artists": [{"name": "Mariah Carey"}],
    "external_ids": {"isrc": "USSM19400325"},
    "album": {
        "name": "Merry Christmas",
        "images": [
            {"url": "https://i.scdn.co/image/small", "width": 64},
            {"url": "https://i.scdn.co/image/big", "width": 640},
        ],
    },
}


async def test_spotify_api_trades_its_key_once_and_reads_tracks(http: SafeHttp) -> None:
    api = spotify_api.SpotifyApi("client", "secret")
    with respx.mock() as mock:
        token = mock.post(spotify_api.ACCOUNTS).respond(
            json={"access_token": "t1", "expires_in": 3600}
        )
        search = mock.get(spotify_api.SEARCH).respond(
            json={"tracks": {"items": [SPOTIFY_TRACK, {"id": "not-a-track"}]}}
        )
        by_isrc = await api.by_isrc(http, "USSM19400325", "ca")
        by_name = await api.search(http, 'All I Want "for" Christmas', "Mariah Carey", "ca")
    basic = base64.b64encode(b"client:secret").decode()
    assert token.call_count == 1
    assert token.calls[0].request.headers["authorization"] == f"Basic {basic}"
    isrc_request, name_request = (call.request for call in search.calls)
    assert isrc_request.headers["authorization"] == "Bearer t1"
    assert (isrc_request.url.params["q"], isrc_request.url.params["market"]) == (
        "isrc:USSM19400325",
        "CA",
    )
    expected = 'track:"All I Want  for  Christmas" artist:"Mariah Carey"'
    assert name_request.url.params["q"] == expected
    found = by_isrc[0]
    assert [track.id for track in by_isrc] == ["0bYg9bo50gSsH3LtXe2SQn"]
    assert (found.title, found.artist, found.duration_ms, found.isrc, found.album) == (
        "All I Want for Christmas Is You",
        "Mariah Carey",
        241106,
        "USSM19400325",
        "Merry Christmas",
    )
    assert found.url == "https://open.spotify.com/track/0bYg9bo50gSsH3LtXe2SQn"
    assert found.artwork_url == "https://i.scdn.co/image/big"
    assert len(by_name) == 1


async def test_spotify_api_renews_an_expired_token_once(http: SafeHttp) -> None:
    api = spotify_api.SpotifyApi("client", "secret")
    with respx.mock() as mock:
        token = mock.post(spotify_api.ACCOUNTS)
        token.side_effect = [
            httpx.Response(200, json={"access_token": "old", "expires_in": 3600}),
            httpx.Response(200, json={"access_token": "new", "expires_in": 3600}),
        ]
        search = mock.get(spotify_api.SEARCH)
        search.side_effect = [
            httpx.Response(401),
            httpx.Response(200, json={"tracks": {"items": [SPOTIFY_TRACK]}}),
        ]
        found = await api.by_isrc(http, "USSM19400325", "us")
    assert token.call_count == 2
    assert search.calls[1].request.headers["authorization"] == "Bearer new"
    assert [track.id for track in found] == ["0bYg9bo50gSsH3LtXe2SQn"]


PREMIUM_REQUIRED = {
    "error": {
        "status": 403,
        "message": "Active premium subscription required for the owner of the app.",
    }
}


async def test_a_refused_spotify_key_rests_for_an_hour_and_says_why_once(
    http: SafeHttp, caplog: pytest.LogCaptureFixture
) -> None:
    caplog.set_level(logging.WARNING, logger="app.resolver")
    api = spotify_api.SpotifyApi("client", "secret")
    with respx.mock() as mock:
        mock.post(spotify_api.ACCOUNTS).respond(json={"access_token": "t", "expires_in": 3600})
        search = mock.get(spotify_api.SEARCH).respond(403, json=PREMIUM_REQUIRED)
        refused = await api.by_isrc(http, "USSM19400325", "us")
        resting = await api.search(http, "All I Want for Christmas Is You", "Mariah Carey", "us")
    assert refused == []
    assert resting == []
    # One request and one plain warning: the hour's other lookups skip Spotify's search.
    assert search.call_count == 1
    warnings = [record.getMessage() for record in caplog.records]
    assert len(warnings) == 1
    assert "spotify key refused status=403" in warnings[0]
    assert "Premium" in warnings[0]


async def test_a_wrong_spotify_secret_is_refused_but_a_bad_request_is_not(
    http: SafeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(spotify_api, "REFUSED_REST_SECONDS", 0)
    api = spotify_api.SpotifyApi("client", "wrong")
    with respx.mock() as mock:
        token = mock.post(spotify_api.ACCOUNTS).respond(400, json={"error": "invalid_client"})
        first = await api.by_isrc(http, "USSM19400325", "us")
        # With no rest left (zero here), the next lookup asks again.
        second = await api.by_isrc(http, "USSM19400325", "us")
        asked = token.call_count
        token.respond(json={"access_token": "t", "expires_in": 3600})
        mock.get(spotify_api.SEARCH).respond(400, json={"error": {"message": "Invalid market"}})
        with pytest.raises(safe_http.BlockedRequest):
            await api.by_isrc(http, "USSM19400325", "xx")
    assert first == []
    assert second == []
    assert asked == 2


async def test_spotify_reads_the_embed_data_then_falls_back_to_page_tags(http: SafeHttp) -> None:
    entity = {
        "name": "Never Gonna Give You Up",
        "duration": 213573,
        "artists": [{"name": "Rick Astley"}],
        "visualIdentity": {
            "image": [
                {"url": "https://image-cdn-fa.spotifycdn.com/image/small", "maxWidth": 64},
                {"url": "https://image-cdn-fa.spotifycdn.com/image/big", "maxWidth": 300},
            ]
        },
    }
    embed = next_data_page({"props": {"pageProps": {"state": {"data": {"entity": entity}}}}})
    page = meta_page(
        {
            "og:title": "Never Gonna Give You Up",
            "og:description": f"Rick Astley {DOT} Whenever You Need Somebody {DOT} Song {DOT} 1987",
            "og:image": "https://i.scdn.co/image/abc",
            "music:duration": "214",
        }
    )
    with respx.mock() as mock:
        embed_route = mock.get(f"https://open.spotify.com/embed/track/{SPOTIFY_ID}")
        mock.get(f"https://open.spotify.com/track/{SPOTIFY_ID}").respond(text=page)
        embed_route.respond(text=embed)
        from_embed = await spotify_meta.track(http, SPOTIFY_ID)
        embed_route.respond(text="<html></html>")
        from_page = await spotify_meta.track(http, SPOTIFY_ID)
    assert from_embed is not None
    assert (from_embed.artist, from_embed.duration_ms) == ("Rick Astley", 213573)
    assert from_embed.artwork_url == "https://image-cdn-fa.spotifycdn.com/image/big"
    assert from_page is not None
    assert (from_page.title, from_page.artist, from_page.duration_ms) == (
        "Never Gonna Give You Up",
        "Rick Astley",
        214_000,
    )


async def test_musicbrainz_leads_from_a_deezer_artist_to_its_spotify_page(
    http: SafeHttp, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setattr(musicbrainz, "BUSY_PAUSES_SECONDS", (0, 0))
    url_page = {"relations": [{"target-type": "artist", "artist": {"id": AEREA_MBID}}]}
    artist = {
        "relations": [
            {"url": {"resource": "https://www.deezer.com/artist/9512854"}},
            {"url": {"resource": f"https://open.spotify.com/artist/{AEREA_SPOTIFY}"}},
            {"url": {"resource": "https://open.spotify.com/artist/not-an-id"}},
        ]
    }
    busy = httpx.Response(503)
    with respx.mock(assert_all_called=False) as mock:
        lookup = mock.get(f"{musicbrainz.API}/url")
        mock.get(f"{musicbrainz.API}/artist/{AEREA_MBID}").respond(json=artist)
        by_name = mock.get(f"{musicbrainz.API}/artist")
        # Busy twice: MusicBrainz is asked again after a pause, then once more.
        lookup.side_effect = [busy, busy, httpx.Response(200, json=url_page)]
        ids = await musicbrainz.spotify_artists(http, "Aerea", "9512854")
        lookup.side_effect = [busy, busy, busy]
        with pytest.raises(safe_http.BlockedRequest):
            await musicbrainz.spotify_artists(http, "Aerea", "9512854")
    assert ids == [AEREA_SPOTIFY]
    params = lookup.calls[2].request.url.params
    assert (params["resource"], params["inc"], params["fmt"]) == (
        "https://www.deezer.com/artist/9512854",
        "artist-rels",
        "json",
    )
    # Found by its Deezer page: the name is never searched.
    assert not by_name.called


MISCHLUFT_MBID = "2a5813d4-03b8-4b14-871b-e1f5866ce31f"
MISCHLUFT_SPOTIFY = "6IPWduBm255hSxmAcNoHjF"


async def test_musicbrainz_finds_an_artist_by_exact_name_when_it_lacks_the_deezer_page(
    http: SafeHttp,
) -> None:
    namesakes = {
        "artists": [
            {"id": MISCHLUFT_MBID, "name": "mischluft", "score": 100},
            {"id": "11111111-2222-3333-4444-555555555555", "name": "Mischluft Kollektiv"},
            {"id": "not-an-mbid", "name": "Mischluft"},
        ]
    }
    links = {
        "relations": [{"url": {"resource": f"https://open.spotify.com/artist/{MISCHLUFT_SPOTIFY}"}}]
    }
    with respx.mock(assert_all_called=False) as mock:
        lookup = mock.get(f"{musicbrainz.API}/url").respond(404, json={"error": "Not Found"})
        search = mock.get(f"{musicbrainz.API}/artist").respond(json=namesakes)
        read = mock.get(f"{musicbrainz.API}/artist/{MISCHLUFT_MBID}").respond(json=links)
        other = mock.get(f"{musicbrainz.API}/artist/11111111-2222-3333-4444-555555555555")
        ids = await musicbrainz.spotify_artists(http, "mischluft", "164263457")
        # A name with quotes or backslashes stays one quoted phrase.
        await musicbrainz.spotify_artists(http, f'The "Best" {chr(92)} Band', None)
    assert ids == [MISCHLUFT_SPOTIFY]
    assert lookup.call_count == 1
    assert search.calls[0].request.url.params["query"] == 'artist:"mischluft"'
    assert search.calls[1].request.url.params["query"] == 'artist:"The Best Band"'
    # Only the exact name is read, and only once.
    assert read.call_count == 1
    assert not other.called


async def test_musicbrainz_reads_an_artist_once_across_both_ways(http: SafeHttp) -> None:
    # Its Deezer page leads to an artist with no Spotify link; the name search finds it again.
    url_page = {"relations": [{"artist": {"id": MISCHLUFT_MBID}}]}
    with respx.mock() as mock:
        mock.get(f"{musicbrainz.API}/url").respond(json=url_page)
        mock.get(f"{musicbrainz.API}/artist").respond(
            json={"artists": [{"id": MISCHLUFT_MBID, "name": "mischluft"}]}
        )
        read = mock.get(f"{musicbrainz.API}/artist/{MISCHLUFT_MBID}").respond(
            json={"relations": []}
        )
        ids = await musicbrainz.spotify_artists(http, "mischluft", "164263457")
        no_name = await musicbrainz.spotify_artists(http, " !? ", "not-a-number")
    assert ids == []
    assert read.call_count == 1
    assert no_name == []


async def test_spotify_artist_embed_lists_the_ten_most_played_tracks(http: SafeHttp) -> None:
    page = track_list_page(
        [
            ("09YIQFg8QleQknfduk71HE", "Monsters", "AEREA", 172400),
            ("0CC1OTd1zrA3k7NyOqyYN1", "Ruido", f"ACIDBOY,{NO_BREAK}Regal,{NO_BREAK}AEREA", 251832),
            ("2cM2GIFXDY07GKbFJN9AFg", "", "AEREA", 226410),
        ]
    )
    with respx.mock() as mock:
        embed = mock.get(f"https://open.spotify.com/embed/artist/{AEREA_SPOTIFY}")
        embed.respond(text=page)
        top = await spotify_meta.top_tracks(http, AEREA_SPOTIFY)
        embed.respond(text="<html></html>")
        empty = await spotify_meta.top_tracks(http, AEREA_SPOTIFY)
        refused = await spotify_meta.top_tracks(http, "../track/x")
    assert [(found.id, found.title, found.artist, found.duration_ms) for found in top] == [
        ("09YIQFg8QleQknfduk71HE", "Monsters", "AEREA", 172400),
        ("0CC1OTd1zrA3k7NyOqyYN1", "Ruido", "ACIDBOY, Regal, AEREA", 251832),
    ]
    assert top[0].url == "https://open.spotify.com/track/09YIQFg8QleQknfduk71HE"
    assert empty == []
    assert refused == []
    assert embed.call_count == 2


async def test_tidal_page_tags_and_not_found_page(http: SafeHttp) -> None:
    good = meta_page(
        {
            "og:title": "Daft Punk - Harder, Better, Faster, Stronger",
            "og:description": "Listen to Harder, Better, Faster, Stronger on TIDAL",
            "og:image": "https://resources.tidal.com/images/x/640x640.jpg",
        }
    )
    missing = meta_page({"og:title": "Not Found - TIDAL", "og:description": "Could not be found."})
    with respx.mock() as mock:
        mock.get("https://tidal.com/browse/track/1550549").respond(text=good)
        mock.get("https://tidal.com/browse/track/2").respond(text=missing)
        found = await page_meta.tidal(http, "1550549")
        assert found is not None
        assert (found.title, found.artist) == ("Harder, Better, Faster, Stronger", "Daft Punk")
        assert await page_meta.tidal(http, "2") is None


async def test_soundcloud_oembed_strips_the_by_suffix(http: SafeHttp) -> None:
    with respx.mock() as mock:
        mock.get("https://soundcloud.com/oembed").respond(
            json={"title": "Flickermood by Forss", "author_name": "Forss", "thumbnail_url": None}
        )
        found = await oembed.soundcloud(http, "forss/flickermood")
    assert found is not None
    assert (found.title, found.artist) == ("Flickermood", "Forss")


async def test_songlink_page_keeps_only_consistent_links(http: SafeHttp) -> None:
    links = [
        {"platform": "tidal", "url": "https://listen.tidal.com/track/1550549"},
        {"platform": "amazonMusic", "url": "https://music.amazon.com/albums/B1?trackAsin=B2"},
        {"platform": "spotify", "url": "https://evil.example/track/1"},
        {"platform": "deezer", "url": "https://www.deezer.com/track/3135556"},
    ]
    page = next_data_page({"props": {"pageProps": {"pageData": {"sections": [{"links": links}]}}}})
    ref = SourceRef("deezer", "3135556", "https://www.deezer.com/track/3135556")
    with respx.mock() as mock:
        mock.get("https://song.link/d/3135556").respond(text=page)
        found = await songlink_page.links(http, ref, "ca")
    assert found == {
        "tidal": ("https://tidal.com/track/1550549", "1550549"),
        "amazon_music": ("https://music.amazon.com/albums/B1?trackAsin=B2", None),
        "deezer": ("https://www.deezer.com/track/3135556", "3135556"),
    }
