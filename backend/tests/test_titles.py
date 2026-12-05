import pytest

from app.core.titles import copy_title


@pytest.mark.parametrize(
    ("title", "taken", "expected"),
    [
        ("Christmas songs", ["Christmas songs"], "Christmas songs (1)"),
        ("Christmas songs", ["Christmas songs", "Christmas songs (1)"], "Christmas songs (2)"),
        # A copy of a copy counts on from the first title, never "(1) (1)".
        ("Christmas songs (1)", ["Christmas songs", "Christmas songs (1)"], "Christmas songs (2)"),
        # The first free number is used again once its calendar is gone.
        ("Christmas songs", ["Christmas songs", "Christmas songs (2)"], "Christmas songs (1)"),
        ("Christmas songs", ["CHRISTMAS SONGS (1)"], "Christmas songs (2)"),
        # A year is part of the title, not a copy number.
        ("Best of (2026)", ["Best of (2026)"], "Best of (2026) (1)"),
        ("(1)", ["(1)"], "(1) (1)"),
    ],
)
def test_a_copy_takes_the_first_free_number(title: str, taken: list[str], expected: str) -> None:
    assert copy_title(title, taken) == expected


def test_a_long_title_is_shortened_to_keep_its_number() -> None:
    title = "x" * 80
    copy = copy_title(title, [title])
    assert copy == "x" * 76 + " (1)"
    assert len(copy) == 80
