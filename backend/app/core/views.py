from collections.abc import Sequence
from datetime import datetime
from zoneinfo import ZoneInfo

from app.config import Settings
from app.core.unlock import unlock_at
from app.models import Calendar, Track
from app.resolver.links import embed_url, songlink_url
from app.schemas import (
    CalendarEditorOut,
    CalendarOut,
    FriendCalendarOut,
    LinkOut,
    LockedTile,
    PublicLink,
    PublicTrack,
    TrackOut,
    UnlockedTile,
)


def share_url(settings: Settings, calendar: Calendar) -> str:
    return f"{settings.public_base_url}/c/{calendar.slug}"


def track_out(track: Track) -> TrackOut:
    return TrackOut(
        id=track.id,
        day=track.day,
        pinned=track.pinned,
        source_url=track.source_url,
        source_platform=track.source_platform,
        title=track.title,
        artist=track.artist,
        artwork_url=track.artwork_url,
        duration_ms=track.duration_ms,
        note=track.note,
        links={
            platform: LinkOut(url=link["url"], badge=link["badge"], method=link.get("method", ""))
            for platform, link in track.links.items()
        },
    )


def public_track(track: Track) -> PublicTrack:
    return PublicTrack(
        title=track.title,
        artist=track.artist,
        artwork_url=track.artwork_url,
        duration_ms=track.duration_ms,
        note=track.note,
        links={
            platform: PublicLink(url=link["url"], badge=link["badge"])
            for platform, link in track.links.items()
        },
        embeds={
            platform: embed
            for platform, link in track.links.items()
            if (embed := embed_url(platform, link))
        },
        songlink_url=songlink_url(track.links),
    )


def calendar_out(settings: Settings, calendar: Calendar, tracks: Sequence[Track]) -> CalendarOut:
    return CalendarOut.model_validate(
        {
            "id": calendar.id,
            "slug": calendar.slug,
            "title": calendar.title,
            "from_name": calendar.from_name,
            "message": calendar.message,
            "start_date": calendar.start_date,
            "day_count": calendar.day_count,
            "layout": calendar.layout,
            "unlock_mode": calendar.unlock_mode,
            "fixed_tz": calendar.fixed_tz,
            "status": calendar.status,
            "created_at": calendar.created_at,
            "published_at": calendar.published_at,
            "share_url": share_url(settings, calendar),
            "has_edit_link": calendar.edit_token_hash is not None,
            "track_count": len(tracks),
            "placed_count": sum(1 for track in tracks if track.day is not None),
        }
    )


def editor_out(
    settings: Settings, calendar: Calendar, tracks: Sequence[Track]
) -> CalendarEditorOut:
    ordered = sorted(tracks, key=lambda track: (track.day is None, track.day or 0, track.id))
    return CalendarEditorOut(
        **calendar_out(settings, calendar, tracks).model_dump(),
        tracks=[track_out(track) for track in ordered],
    )


def friend_view(
    calendar: Calendar, tracks: Sequence[Track], zone: ZoneInfo, now: datetime
) -> FriendCalendarOut:
    by_day = {track.day: track for track in tracks if track.day is not None}
    tiles: list[LockedTile | UnlockedTile] = []
    for day in range(1, calendar.day_count + 1):
        opens_at = unlock_at(calendar.start_date, day, zone)
        if now < opens_at:
            tiles.append(LockedTile(day=day, unlock_at=opens_at, booked=day in by_day))
            continue
        track = by_day.get(day)
        tiles.append(
            UnlockedTile(day=day, unlock_at=opens_at, track=public_track(track) if track else None)
        )
    return FriendCalendarOut.model_validate(
        {
            "slug": calendar.slug,
            "title": calendar.title,
            "from_name": calendar.from_name,
            "message": calendar.message,
            "layout": calendar.layout,
            "day_count": calendar.day_count,
            "start_date": calendar.start_date,
            "timezone": zone.key,
            "server_now": now,
            "tiles": tiles,
        }
    )
