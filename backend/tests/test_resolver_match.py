import pytest

from app.resolver.match import best_match, clean_title, search_title, split_video_title
from tests.resolver_helpers import candidate

EN_DASH = chr(0x2013)


@pytest.mark.parametrize(
    ("raw", "clean"),
    [
        ("Never Gonna Give You Up (Official Music Video)", "never gonna give you up"),
        ("Harder, Better, Faster, Stronger", "harder better faster stronger"),
        ("Song - 2011 Remaster", "song"),
        ("Song - Remastered 2009", "song"),
        ("Song (feat. Someone)", "song"),
        ("Song [Official Audio] (Lyrics)", "song"),
        ("Song (Remix)", "song remix"),
        ("Song - Live", "song live"),
        ("Song (Make My Wish Come True Edition)", "song"),
        ("Cr" + chr(0xE8) + "me Br" + chr(0xFB) + "l" + chr(0xE9) + "e", "creme brulee"),
    ],
)
def test_clean_title(raw: str, clean: str) -> None:
    assert clean_title(raw) == clean


def test_video_titles_split_into_artist_and_song() -> None:
    assert split_video_title("Daft Punk - One More Time (Official Video)", "Daft Punk") == (
        "Daft Punk",
        "One More Time (Official Video)",
    )
    assert split_video_title(f"Stromae {EN_DASH} Alors on danse", "StromaeVEVO") == (
        "Stromae",
        "Alors on danse",
    )
    assert split_video_title("Alors on danse", "StromaeVEVO") == ("Stromae", "Alors on danse")
    assert split_video_title("Flowers", "Miley Cyrus - Topic") == ("Miley Cyrus", "Flowers")


def test_picks_the_original_over_remix_and_live() -> None:
    candidates = [
        candidate(
            "deezer", "1", "Harder Better Faster Stronger (The Neptunes Remix)", "Daft Punk", 312
        ),
        candidate("deezer", "2", "Harder, Better, Faster, Stronger (Live)", "Daft Punk", 230),
        candidate("deezer", "3", "Harder, Better, Faster, Stronger", "Daft Punk", 226),
    ]
    match = best_match("Harder, Better, Faster, Stronger", "Daft Punk", 224_693, candidates, 3000)
    assert match is not None
    assert (match[0].id, match[1]) == ("3", "exact")


def test_never_returns_a_wrong_song() -> None:
    candidates = [
        candidate("deezer", "1", "Stronger", "Kanye West", 312),
        candidate("deezer", "2", "Harder, Better, Faster, Stronger", "Daft Punk", 260),
    ]
    assert best_match("Stronger", "Daft Punk", 226_000, candidates, 3000) is None
    assert (
        best_match("Harder, Better, Faster, Stronger", "Daft Punk", 226_000, candidates, 3000)
        is None
    )


def test_featured_artists_still_match_and_unknown_duration_is_only_matched() -> None:
    found = best_match(
        "Get Lucky",
        "Daft Punk, Pharrell Williams",
        None,
        [
            candidate(
                "youtube_music", "abc", "Get Lucky (feat. Pharrell Williams)", "Daft Punk", 248
            )
        ],
        3000,
    )
    assert found is not None
    assert found[1] == "matched"


def test_search_title_drops_brackets_and_suffixes() -> None:
    assert search_title("Get Lucky (Radio Edit - feat. Pharrell Williams)") == "Get Lucky"
    assert search_title("Song - 2011 Remaster") == "Song"
    assert search_title("HUMBLE.") == "HUMBLE."
    assert search_title("(Untitled)") == "(Untitled)"
