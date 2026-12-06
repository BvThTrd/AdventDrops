import asyncio
import io
import re
from collections import defaultdict
from copy import deepcopy
from datetime import UTC, date, datetime, time
from typing import Annotated, Any

import segno
from fastapi import APIRouter, Depends, Path, Query, Response
from sqlalchemy import ColumnElement, delete, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app import received
from app.auth.creator_sessions import can_manage, grant_access, live_invite, require_creator
from app.auth.edit_links import edit_link, new_edit_token, rotate
from app.auth.origin import require_same_origin
from app.config import Settings
from app.core.shuffle import shuffled_days
from app.core.slugs import new_slug
from app.core.titles import copy_title
from app.core.unlock import calendar_zone, zone_or_none
from app.core.views import calendar_out, editor_out, friend_view, share_url, track_out
from app.deps import Db, KeysDep, ResolverDep, SettingsDep
from app.errors import AppError
from app.invites import service as invites
from app.models import Calendar, CalendarAccess, CreatorSession, InviteCode, Track, utcnow
from app.ratings import service as ratings
from app.resolver.learned import remember
from app.resolver.links import exact_items, search_link
from app.resolver.parse import is_amazon_music_url
from app.resolver.service import ResolveError, Resolver, resolve_for_creator
from app.resolver.types import Link, Platform, SourceRef
from app.schemas import (
    CalendarEditorOut,
    CalendarIn,
    CalendarOut,
    CalendarPatch,
    CalendarStatsOut,
    EditLinkOut,
    FriendCalendarOut,
    InviteCodeOut,
    OrderIn,
    PublishOut,
    ReceivedCalendarOut,
    TrackAddIn,
    TrackOut,
    TrackPatch,
)

router = APIRouter(prefix="/api", dependencies=[Depends(require_same_origin)])
Creator = Annotated[CreatorSession, Depends(require_creator)]
SlugPath = Annotated[str, Path(min_length=1, max_length=16)]

MAX_TRACKS_PER_CALENDAR = 60
RESOLVE_ERRORS: dict[str, tuple[int, str]] = {
    "not_a_link": (400, "Paste a link to one song."),
    "not_a_track": (400, "This link is not a single song."),
    "unknown_platform": (
        400,
        "Use a link from Spotify, YouTube, Deezer, Apple Music, SoundCloud or Tidal.",
    ),
    "amazon_source": (
        400,
        "Amazon Music links cannot be read. Paste the same song from another platform.",
    ),
    "not_found": (404, "This song could not be found. Check the link."),
    "quota": (429, "You reached today's limit of new songs. Try again tomorrow."),
}
# One worker process: an in-memory lock per calendar keeps day assignments race-free.
_calendar_locks: defaultdict[int, asyncio.Lock] = defaultdict(asyncio.Lock)


async def owned_calendar(db: AsyncSession, session: CreatorSession, calendar_id: int) -> Calendar:
    calendar = await db.get(Calendar, calendar_id)
    if calendar is None or not await can_manage(db, session, calendar):
        raise AppError(404, "not_found", "Calendar not found.")
    if calendar.status == "disabled":
        raise AppError(403, "disabled", "This calendar was disabled by the site admin.")
    return calendar


async def tracks_of(db: AsyncSession, calendar_id: int) -> list[Track]:
    return list(
        await db.scalars(select(Track).where(Track.calendar_id == calendar_id).order_by(Track.id))
    )


async def editor_view(
    db: AsyncSession, settings: Settings, calendar: Calendar
) -> CalendarEditorOut:
    return editor_out(settings, calendar, await tracks_of(db, calendar.id))


async def assign_days(db: AsyncSession, tracks: list[Track], days: dict[int, int | None]) -> None:
    """Clears every day first so swapping two songs never trips the one-song-per-day rule."""
    await db.execute(
        update(Track).where(Track.id.in_([track.id for track in tracks])).values(day=None)
    )
    for track in tracks:
        track.day = days[track.id]
    await db.flush()


def already_added(tracks: list[Track], links: dict[str, Any]) -> Track | None:
    """The calendar's song that a pasted one is: both name the same platform item for certain
    (the same link pasted again, or the song already added from another platform)."""
    pasted = exact_items(links)
    return next((track for track in tracks if exact_items(track.links) & pasted), None)


_LINK_IN_TEXT = re.compile(r"https?://\S+")


def link_in(text: str) -> str:
    """The link in what was pasted: share buttons often copy a sentence around it ("Listen to
    ... on #SoundCloud https://on.soundcloud.com/...")."""
    found = _LINK_IN_TEXT.search(text)
    return found.group(0) if found else text.strip()


async def manual_link(
    resolver: Resolver, platform: Platform, text: str
) -> tuple[dict[str, str], SourceRef | None]:
    """The link as stored on the track, and the song it names when it can be read (Amazon Music
    links cannot, so they are kept for this calendar only). A short link from a share button
    (on.soundcloud.com, spotify.link, link.deezer.com) is followed to the song it opens."""
    url = link_in(text)
    if platform == "amazon_music":
        if is_amazon_music_url(url):
            return Link(url, "exact", "manual").to_dict(), None
        raise AppError(400, "bad_link", "This is not an Amazon Music link.")
    try:
        parsed = await resolver.source_ref(url)
    except ResolveError as exc:
        raise AppError(400, "bad_link", "This link is not a song on that platform.") from exc
    if parsed.platform != platform:
        raise AppError(400, "bad_link", "This link is not a song on that platform.")
    return Link(parsed.url, "exact", "manual", parsed.id).to_dict(), parsed


async def mine(db: AsyncSession, session: CreatorSession) -> ColumnElement[bool]:
    """The calendars My calendars lists: those of the invite, and those an edit link opened."""
    granted = select(CalendarAccess.calendar_id).where(CalendarAccess.session_id == session.id)
    conditions: list[ColumnElement[bool]] = [Calendar.id.in_(granted)]
    invite = await live_invite(db, session)
    if invite is not None:
        conditions.append(Calendar.invite_id == invite.id)
    return or_(*conditions)


@router.get("/my/calendars")
async def my_calendars(db: Db, settings: SettingsDep, session: Creator) -> list[CalendarOut]:
    calendars = (
        await db.scalars(
            select(Calendar).where(await mine(db, session)).order_by(Calendar.created_at.desc())
        )
    ).all()
    tracks = (
        await db.scalars(select(Track).where(Track.calendar_id.in_([c.id for c in calendars])))
    ).all()
    by_calendar: defaultdict[int, list[Track]] = defaultdict(list)
    for track in tracks:
        by_calendar[track.calendar_id].append(track)
    return [calendar_out(settings, c, by_calendar[c.id]) for c in calendars]


@router.get("/my/received")
async def my_received(db: Db, session: Creator) -> list[ReceivedCalendarOut]:
    return [
        ReceivedCalendarOut(
            slug=calendar.slug,
            title=calendar.title,
            from_name=calendar.from_name,
            start_date=calendar.start_date,
            day_count=calendar.day_count,
            opened_at=opened_at,
        )
        for calendar, opened_at in await received.listed(db, session)
    ]


@router.delete("/my/received/{slug}", status_code=204)
async def forget_received(slug: SlugPath, db: Db, session: Creator) -> None:
    await received.forget(db, session, slug)


async def own_invite(db: AsyncSession, session: CreatorSession) -> InviteCode:
    invite = await live_invite(db, session)
    if invite is None:
        raise AppError(404, "no_invite", "This browser is not signed in with an invite.")
    return invite


@router.get("/my/invite")
async def my_invite(
    db: Db, settings: SettingsDep, keys: KeysDep, session: Creator
) -> InviteCodeOut:
    """The signed-in person's own code, to sign in on another device."""
    code = invites.reveal_code(keys, await own_invite(db, session))
    return InviteCodeOut(code=code, link=invites.invite_link(settings, code))


@router.get("/my/invite/qr.svg")
async def my_invite_qr(db: Db, settings: SettingsDep, keys: KeysDep, session: Creator) -> Response:
    code = invites.reveal_code(keys, await own_invite(db, session))
    buffer = io.BytesIO()
    segno.make(invites.invite_link(settings, code), error="m").save(
        buffer, kind="svg", scale=8, border=2, dark="#000000", light="#FFFFFF", xmldecl=False
    )
    return Response(buffer.getvalue(), media_type="image/svg+xml")


@router.post("/calendars", status_code=201)
async def create_calendar(
    body: CalendarIn, db: Db, settings: SettingsDep, session: Creator
) -> CalendarEditorOut:
    if session.invite_id is None:
        raise AppError(403, "no_invite", "Open your invite link to create a calendar.")
    if not await invites.consume_use(db, session.invite_id, utcnow()):
        raise AppError(409, "invite_used_up", "This invite has no calendars left.")
    calendar = Calendar(
        slug=new_slug(),
        invite_id=session.invite_id,
        creator_session_id=session.id,
        **body.model_dump(),
    )
    db.add(calendar)
    await db.flush()
    await grant_access(db, session.id, calendar.id)
    await db.commit()
    return editor_out(settings, calendar, [])


@router.post("/calendars/{calendar_id}/duplicate", status_code=201)
async def duplicate_calendar(
    calendar_id: int, db: Db, settings: SettingsDep, session: Creator
) -> CalendarEditorOut:
    """A draft copy with the same settings, songs, days, pins and notes, made with the signed-in
    invite: it takes one use, like any new calendar. Friends' ratings and opens stay with the
    original, and the copy gets its own share link once published."""
    source = await owned_calendar(db, session, calendar_id)
    if session.invite_id is None:
        raise AppError(403, "no_invite", "Open your invite link to create a calendar.")
    async with _calendar_locks[source.id]:
        songs = await tracks_of(db, source.id)
        titles = (await db.scalars(select(Calendar.title).where(await mine(db, session)))).all()
        if not await invites.consume_use(db, session.invite_id, utcnow()):
            raise AppError(409, "invite_used_up", "This invite has no calendars left.")
        copy = Calendar(
            slug=new_slug(),
            invite_id=session.invite_id,
            creator_session_id=session.id,
            title=copy_title(source.title, titles),
            from_name=source.from_name,
            message=source.message,
            start_date=source.start_date,
            day_count=source.day_count,
            unlock_mode=source.unlock_mode,
            fixed_tz=source.fixed_tz,
            theme=source.theme,
            layout=source.layout,
        )
        db.add(copy)
        await db.flush()
        db.add_all(
            Track(
                calendar_id=copy.id,
                day=song.day,
                pinned=song.pinned,
                position=song.position,
                source_url=song.source_url,
                source_platform=song.source_platform,
                title=song.title,
                artist=song.artist,
                artwork_url=song.artwork_url,
                isrc=song.isrc,
                duration_ms=song.duration_ms,
                # Its own copy, so the two calendars never share a link.
                links=deepcopy(song.links),
                note=song.note,
            )
            for song in songs
        )
        await grant_access(db, session.id, copy.id)
        await db.commit()
    return await editor_view(db, settings, copy)


@router.get("/calendars/{calendar_id}")
async def get_calendar(
    calendar_id: int, db: Db, settings: SettingsDep, session: Creator
) -> CalendarEditorOut:
    return await editor_view(db, settings, await owned_calendar(db, session, calendar_id))


@router.patch("/calendars/{calendar_id}")
async def update_calendar(
    calendar_id: int, body: CalendarPatch, db: Db, settings: SettingsDep, session: Creator
) -> CalendarEditorOut:
    calendar = await owned_calendar(db, session, calendar_id)
    changes: dict[str, Any] = {
        key: value
        for key, value in body.model_dump(exclude_unset=True).items()
        if value is not None or key == "fixed_tz"
    }
    mode = changes.get("unlock_mode", calendar.unlock_mode)
    zone_name = changes.get("fixed_tz", calendar.fixed_tz)
    if mode == "fixed" and zone_or_none(zone_name) is None:
        raise AppError(422, "invalid_request", "Pick a valid time zone.")
    if mode == "local":
        changes["fixed_tz"] = None
    async with _calendar_locks[calendar.id]:
        if "day_count" in changes:
            await db.execute(
                update(Track)
                .where(Track.calendar_id == calendar.id, Track.day > changes["day_count"])
                .values(day=None, pinned=False)
            )
        for key, value in changes.items():
            setattr(calendar, key, value)
        await db.commit()
    return await editor_view(db, settings, calendar)


@router.delete("/calendars/{calendar_id}", status_code=204)
async def delete_calendar(calendar_id: int, db: Db, session: Creator) -> None:
    calendar = await owned_calendar(db, session, calendar_id)
    await db.execute(delete(Calendar).where(Calendar.id == calendar.id))
    await db.commit()


@router.post("/calendars/{calendar_id}/tracks", status_code=201)
async def add_track(
    calendar_id: int,
    body: TrackAddIn,
    db: Db,
    settings: SettingsDep,
    session: Creator,
    resolver: ResolverDep,
) -> TrackOut:
    calendar = await owned_calendar(db, session, calendar_id)
    if len(await tracks_of(db, calendar.id)) >= MAX_TRACKS_PER_CALENDAR:
        raise AppError(
            409, "too_many_tracks", f"A calendar holds at most {MAX_TRACKS_PER_CALENDAR} songs."
        )
    try:
        payload = await resolve_for_creator(
            db, resolver, body.url, session.id, settings.lookup_daily_quota
        )
    except ResolveError as exc:
        status, message = RESOLVE_ERRORS.get(exc.code, (400, "This link cannot be used."))
        raise AppError(status, f"resolve_{exc.code}", message) from exc
    async with _calendar_locks[calendar.id]:
        tracks = await tracks_of(db, calendar.id)
        # Under the lock: a slow lookup invites a second paste, and two adds of one song can race.
        twin = already_added(tracks, payload["links"])
        if twin is not None:
            raise AppError(
                409,
                "already_added",
                "This song is already in the calendar.",
                extra={"track": track_out(twin).model_dump(mode="json")},
            )
        taken = {track.day for track in tracks}
        free_day = next((day for day in range(1, calendar.day_count + 1) if day not in taken), None)
        track = Track(
            calendar_id=calendar.id,
            day=free_day,
            source_url=payload["source_url"],
            source_platform=payload["source_platform"],
            title=str(payload["title"])[:200],
            artist=str(payload["artist"])[:200],
            artwork_url=payload["artwork_url"],
            isrc=payload["isrc"],
            duration_ms=payload["duration_ms"],
            links=payload["links"],
        )
        db.add(track)
        await db.commit()
    return track_out(track)


@router.patch("/calendars/{calendar_id}/tracks/{track_id}")
async def update_track(
    calendar_id: int,
    track_id: int,
    body: TrackPatch,
    db: Db,
    settings: SettingsDep,
    session: Creator,
    resolver: ResolverDep,
) -> TrackOut:
    calendar = await owned_calendar(db, session, calendar_id)
    track = await db.get(Track, track_id)
    if track is None or track.calendar_id != calendar.id:
        raise AppError(404, "not_found", "Song not found.")
    for key in ("note", "pinned", "title", "artist"):
        value = getattr(body, key)
        if value is not None:
            setattr(track, key, value)
    pasted: list[tuple[Platform, SourceRef]] = []
    if body.links:
        links = dict(track.links)
        for platform, url in body.links.items():
            if url:
                links[platform], ref = await manual_link(resolver, platform, url)
                if ref is not None:
                    pasted.append((platform, ref))
            else:
                links[platform] = Link(
                    search_link(platform, track.title, track.artist, settings.itunes_country),
                    "search",
                    "search",
                ).to_dict()
        track.links = links
    await db.commit()
    # Saved first: a link that is not the very song stays on this calendar, unshared.
    for platform, ref in pasted:
        await remember(db, resolver, track, platform, ref)
    return track_out(track)


@router.delete("/calendars/{calendar_id}/tracks/{track_id}", status_code=204)
async def delete_track(calendar_id: int, track_id: int, db: Db, session: Creator) -> None:
    calendar = await owned_calendar(db, session, calendar_id)
    await db.execute(delete(Track).where(Track.id == track_id, Track.calendar_id == calendar.id))
    await db.commit()


@router.put("/calendars/{calendar_id}/order")
async def reorder(
    calendar_id: int, body: OrderIn, db: Db, settings: SettingsDep, session: Creator
) -> CalendarEditorOut:
    calendar = await owned_calendar(db, session, calendar_id)
    async with _calendar_locks[calendar.id]:
        tracks = await tracks_of(db, calendar.id)
        wanted = {item.track_id: item.day for item in body.days}
        if set(wanted) != {track.id for track in tracks}:
            raise AppError(400, "bad_order", "Send every song of the calendar exactly once.")
        days = [day for day in wanted.values() if day is not None]
        if len(days) != len(set(days)) or any(day > calendar.day_count for day in days):
            raise AppError(400, "bad_order", "Each day holds one song.")
        await assign_days(db, tracks, wanted)
        await db.commit()
    return await editor_view(db, settings, calendar)


@router.post("/calendars/{calendar_id}/shuffle")
async def shuffle(
    calendar_id: int, db: Db, settings: SettingsDep, session: Creator
) -> CalendarEditorOut:
    calendar = await owned_calendar(db, session, calendar_id)
    async with _calendar_locks[calendar.id]:
        tracks = await tracks_of(db, calendar.id)
        await assign_days(db, tracks, shuffled_days(tracks, calendar.day_count))
        await db.commit()
    return await editor_view(db, settings, calendar)


@router.post("/calendars/{calendar_id}/publish")
async def publish(calendar_id: int, db: Db, settings: SettingsDep, session: Creator) -> PublishOut:
    calendar = await owned_calendar(db, session, calendar_id)
    edit_url = None
    if calendar.edit_token_hash is None:
        token, token_hash = new_edit_token()
        calendar.edit_token_hash = token_hash
        edit_url = edit_link(settings, token)
    calendar.status = "published"
    calendar.published_at = calendar.published_at or utcnow()
    await db.commit()
    return PublishOut(
        calendar=calendar_out(settings, calendar, await tracks_of(db, calendar.id)),
        edit_url=edit_url,
    )


@router.post("/calendars/{calendar_id}/unpublish")
async def unpublish(
    calendar_id: int, db: Db, settings: SettingsDep, session: Creator
) -> CalendarOut:
    calendar = await owned_calendar(db, session, calendar_id)
    calendar.status = "draft"
    await db.commit()
    return calendar_out(settings, calendar, await tracks_of(db, calendar.id))


@router.post("/calendars/{calendar_id}/edit-link")
async def new_edit_link(
    calendar_id: int, db: Db, settings: SettingsDep, session: Creator
) -> EditLinkOut:
    calendar = await owned_calendar(db, session, calendar_id)
    token = await rotate(db, calendar)
    await grant_access(db, session.id, calendar.id)
    await db.commit()
    return EditLinkOut(edit_url=edit_link(settings, token))


@router.get("/calendars/{calendar_id}/preview")
async def preview(
    calendar_id: int,
    db: Db,
    session: Creator,
    as_of: date | None = None,
    tz: Annotated[str | None, Query(max_length=64)] = None,
) -> FriendCalendarOut:
    """The friends' view at noon on `as_of`, in their zone (or the calendar's fixed one)."""
    calendar = await owned_calendar(db, session, calendar_id)
    zone = calendar_zone(calendar, tz)
    now = utcnow() if as_of is None else datetime.combine(as_of, time(12, 0), zone).astimezone(UTC)
    return friend_view(calendar, await tracks_of(db, calendar.id), zone, now)


@router.get("/calendars/{calendar_id}/stats")
async def calendar_stats(calendar_id: int, db: Db, session: Creator) -> CalendarStatsOut:
    calendar = await owned_calendar(db, session, calendar_id)
    return await ratings.summary(db, calendar.id)


@router.get("/calendars/{calendar_id}/qr.svg")
async def share_qr(calendar_id: int, db: Db, settings: SettingsDep, session: Creator) -> Response:
    calendar = await owned_calendar(db, session, calendar_id)
    buffer = io.BytesIO()
    segno.make(share_url(settings, calendar), error="m").save(
        buffer, kind="svg", scale=8, border=2, dark="#0A0E1A", light="#FFFFFF", xmldecl=False
    )
    return Response(buffer.getvalue(), media_type="image/svg+xml")
