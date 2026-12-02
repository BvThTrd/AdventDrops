from datetime import UTC, date, datetime
from random import Random
from zoneinfo import ZoneInfo

import pytest

from app.core.shuffle import shuffled_days
from app.core.unlock import calendar_zone, unlock_at, zone_or_none
from app.core.views import friend_view
from app.models import Calendar, Track

DEC_1 = date(2026, 12, 1)


def calendar(**overrides: object) -> Calendar:
    values: dict[str, object] = {
        "id": 1,
        "slug": "AbCdEfGh1234",
        "title": "Noel",
        "from_name": "Kiki",
        "message": "",
        "start_date": DEC_1,
        "day_count": 24,
        "layout": "scrambled",
        "unlock_mode": "local",
        "fixed_tz": None,
    }
    values.update(overrides)
    return Calendar(**values)


def track(track_id: int, day: int | None, pinned: bool = False) -> Track:
    return Track(
        id=track_id,
        calendar_id=1,
        day=day,
        pinned=pinned,
        source_url=f"https://www.deezer.com/track/{track_id}",
        source_platform="deezer",
        title=f"Secret song {track_id}",
        artist="Secret artist",
        artwork_url="https://cdn-images.dzcdn.net/secret.jpg",
        duration_ms=1000,
        note="a note",
        links={"deezer": {"url": "https://www.deezer.com/track/1", "badge": "exact", "id": "1"}},
    )


@pytest.mark.parametrize(
    ("zone", "day", "expected"),
    [
        ("America/Montreal", 1, datetime(2026, 12, 1, 5, 0, tzinfo=UTC)),
        ("Europe/Paris", 1, datetime(2026, 11, 30, 23, 0, tzinfo=UTC)),
        ("Pacific/Kiritimati", 1, datetime(2026, 11, 30, 10, 0, tzinfo=UTC)),
        ("America/Montreal", 24, datetime(2026, 12, 24, 5, 0, tzinfo=UTC)),
        ("UTC", 13, datetime(2026, 12, 13, 0, 0, tzinfo=UTC)),
    ],
)
def test_tiles_open_at_local_midnight(zone: str, day: int, expected: datetime) -> None:
    assert unlock_at(DEC_1, day, ZoneInfo(zone)) == expected


def test_utc_plus_14_opens_19_hours_before_montreal() -> None:
    earliest = unlock_at(DEC_1, 1, ZoneInfo("Pacific/Kiritimati"))
    montreal = unlock_at(DEC_1, 1, ZoneInfo("America/Montreal"))
    assert (montreal - earliest).total_seconds() == 19 * 3600


def test_midnight_skipped_by_dst_opens_right_after_the_gap() -> None:
    santiago = ZoneInfo("America/Santiago")
    opens = unlock_at(date(2026, 9, 6), 1, santiago)
    assert opens == datetime(2026, 9, 6, 4, 0, tzinfo=UTC)
    assert opens.astimezone(santiago).hour == 1


@pytest.mark.parametrize(
    "name", ["", "Not/AZone", "../../etc/passwd", "America/Montreal/../x", "a" * 70, None]
)
def test_invalid_zone_names_are_refused(name: str | None) -> None:
    assert zone_or_none(name) is None


def test_fixed_mode_ignores_the_friends_zone() -> None:
    fixed = calendar(unlock_mode="fixed", fixed_tz="Europe/Paris")
    assert calendar_zone(fixed, "Pacific/Kiritimati").key == "Europe/Paris"
    assert calendar_zone(calendar(), "Pacific/Kiritimati").key == "Pacific/Kiritimati"
    assert calendar_zone(calendar(), "garbage").key == "UTC"


@pytest.mark.parametrize(
    ("now", "unlocked"),
    [
        (datetime(2026, 11, 30, 12, 0, tzinfo=UTC), 0),
        (datetime(2026, 12, 1, 5, 0, tzinfo=UTC), 1),
        (datetime(2026, 12, 13, 15, 0, tzinfo=UTC), 13),
        (datetime(2026, 12, 24, 5, 0, tzinfo=UTC), 24),
    ],
)
def test_locked_tiles_carry_no_song(now: datetime, unlocked: int) -> None:
    tracks = [track(day, day) for day in range(1, 24)]
    view = friend_view(calendar(), tracks, ZoneInfo("America/Montreal"), now)
    states = [tile.state for tile in view.tiles]
    assert states.count("unlocked") == unlocked
    for tile in view.model_dump(mode="json")["tiles"]:
        if tile["state"] == "locked":
            assert set(tile) == {"day", "state", "unlock_at", "booked"}
            assert tile["booked"] is (tile["day"] != 24)
    rendered = view.model_dump_json()
    for day in range(unlocked + 1, 24):
        assert f'Secret song {day}"' not in rendered


def test_shuffle_keeps_pins_and_fills_free_days() -> None:
    tracks = [track(1, 24, pinned=True), *(track(n, n) for n in range(2, 30))]
    plan = shuffled_days(tracks, 24, Random(7))
    assert plan[1] == 24
    placed = [day for day in plan.values() if day is not None]
    assert sorted(placed) == list(range(1, 25))
    assert sum(1 for day in plan.values() if day is None) == len(tracks) - 24
