import pytest

from app.resolver.parse import UnsupportedUrl, parse_music_url
from app.resolver.types import ShortLink, SourceRef

SPOTIFY_ID = "4cOdK2wGLETKBW3PvgPWqT"


@pytest.mark.parametrize(
    ("raw", "platform", "item_id", "url"),
    [
        (f"https://open.spotify.com/track/{SPOTIFY_ID}?si=x", "spotify", SPOTIFY_ID, None),
        (f"https://open.spotify.com/intl-fr/track/{SPOTIFY_ID}", "spotify", SPOTIFY_ID, None),
        (f"spotify:track:{SPOTIFY_ID}", "spotify", SPOTIFY_ID, None),
        (f"open.spotify.com/embed/track/{SPOTIFY_ID}", "spotify", SPOTIFY_ID, None),
        ("https://www.youtube.com/watch?v=dQw4w9WgXcQ&list=PL1", "youtube", "dQw4w9WgXcQ", None),
        ("https://youtu.be/dQw4w9WgXcQ?t=42", "youtube", "dQw4w9WgXcQ", None),
        ("https://m.youtube.com/watch?v=dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ", None),
        ("https://www.youtube.com/shorts/dQw4w9WgXcQ", "youtube", "dQw4w9WgXcQ", None),
        (
            "https://music.youtube.com/watch?v=lYBUbBu4W08&si=x",
            "youtube_music",
            "lYBUbBu4W08",
            "https://music.youtube.com/watch?v=lYBUbBu4W08",
        ),
        ("https://www.deezer.com/fr/track/3135556", "deezer", "3135556", None),
        ("https://deezer.com/track/3135556?utm_source=x", "deezer", "3135556", None),
        (
            "https://music.apple.com/ca/album/harder-better/697194953?i=697195787",
            "apple_music",
            "697195787",
            "https://music.apple.com/ca/song/697195787",
        ),
        (
            "https://music.apple.com/fr/song/one-more-time/697194954",
            "apple_music",
            "697194954",
            "https://music.apple.com/fr/song/697194954",
        ),
        (
            "https://music.apple.com/album/x/1?i=2",
            "apple_music",
            "2",
            "https://music.apple.com/us/song/2",
        ),
        ("https://soundcloud.com/forss/flickermood", "soundcloud", "forss/flickermood", None),
        ("https://soundcloud.com/me/demo/s-AbCd123", "soundcloud", "me/demo/s-AbCd123", None),
        ("https://tidal.com/browse/track/1550549", "tidal", "1550549", None),
        ("https://listen.tidal.com/track/1550549", "tidal", "1550549", None),
    ],
)
def test_supported_track_links(raw: str, platform: str, item_id: str, url: str | None) -> None:
    parsed = parse_music_url(raw, "us")
    assert isinstance(parsed, SourceRef)
    assert (parsed.platform, parsed.id) == (platform, item_id)
    if url:
        assert parsed.url == url


@pytest.mark.parametrize(
    "raw",
    [
        "https://spotify.link/AbCdEf123",
        "https://deezer.page.link/xyz",
        "https://on.soundcloud.com/AbC",
    ],
)
def test_short_links_are_followed_later(raw: str) -> None:
    assert isinstance(parse_music_url(raw, "us"), ShortLink)


@pytest.mark.parametrize(
    ("raw", "reason"),
    [
        (f"https://open.spotify.com/album/{SPOTIFY_ID}", "not_a_track"),
        (f"https://open.spotify.com/playlist/{SPOTIFY_ID}", "not_a_track"),
        ("https://open.spotify.com/track/short", "not_a_track"),
        ("https://www.youtube.com/playlist?list=PL123", "not_a_track"),
        ("https://soundcloud.com/forss/sets/album", "not_a_track"),
        ("https://soundcloud.com/forss", "not_a_track"),
        ("https://music.amazon.com/tracks/B00ZWDOTGW", "amazon_source"),
        ("https://evil.example/track/1", "unknown_platform"),
        ("http://127.0.0.1/admin", "unknown_platform"),
        ("", "not_a_link"),
        ("https://open.spotify.com/track/" + "a" * 600, "not_a_link"),
    ],
)
def test_unsupported_links(raw: str, reason: str) -> None:
    with pytest.raises(UnsupportedUrl) as caught:
        parse_music_url(raw, "us")
    assert caught.value.reason == reason
