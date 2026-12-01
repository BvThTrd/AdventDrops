import secrets
from random import Random

from app.models import Track


def shuffled_days(
    tracks: list[Track], day_count: int, rng: Random | None = None
) -> dict[int, int | None]:
    """New day for each track: pinned tracks keep theirs, the others fill the free days at random.

    Tracks beyond the free days end up unplaced (None).
    """
    rng = rng or secrets.SystemRandom()
    kept = {track.id: track.day for track in tracks if track.pinned and track.day is not None}
    free_days = [day for day in range(1, day_count + 1) if day not in kept.values()]
    movable = [track for track in tracks if track.id not in kept]
    rng.shuffle(movable)
    rng.shuffle(free_days)
    placed = {track.id: day for track, day in zip(movable, free_days, strict=False)}
    return {track.id: kept.get(track.id, placed.get(track.id)) for track in tracks}
