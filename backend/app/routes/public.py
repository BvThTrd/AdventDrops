import hashlib
import hmac
from datetime import datetime
from typing import Annotated, Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, Path, Query, Request, Response
from fastapi.responses import JSONResponse
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app import received
from app.auth.client_ip import client_ip
from app.auth.creator_sessions import can_manage, load_session
from app.auth.origin import require_same_origin
from app.core import ics
from app.core.rate_limit import SlidingWindowLimiter
from app.core.unlock import calendar_zone, unlock_at
from app.core.views import friend_view, share_url
from app.deps import Db, KeysDep, SettingsDep
from app.errors import AppError
from app.models import Calendar, Report, Track, utcnow
from app.ratings import opens
from app.ratings import service as ratings
from app.ratings.listeners import (
    listener_key,
    listener_token,
    new_listener_token,
    set_listener_cookie,
)
from app.schemas import FriendCalendarOut, MyRatingsOut, OpensIn, RatingIn, ReportIn

router = APIRouter(prefix="/api/c", dependencies=[Depends(require_same_origin)])
TimezoneQuery = Annotated[str | None, Query(max_length=64)]
DayPath = Annotated[int, Path(ge=1, le=31)]


def limit(request: Request, limiter_name: str) -> None:
    limiter: SlidingWindowLimiter = getattr(request.app.state, limiter_name)
    if not limiter.allow(client_ip(request)):
        raise AppError(429, "rate_limited", "Slow down a little.", headers={"Retry-After": "60"})


async def published(db: AsyncSession, slug: str) -> Calendar:
    """Unknown, draft and disabled calendars all look the same from outside."""
    calendar = await db.scalar(select(Calendar).where(Calendar.slug == slug))
    if calendar is None or calendar.status != "published":
        raise AppError(404, "unavailable", "This calendar is not available.")
    return calendar


@router.get("/{slug}")
async def calendar_for_friends(
    slug: str, request: Request, db: Db, tz: TimezoneQuery = None
) -> FriendCalendarOut:
    limit(request, "public_limiter")
    calendar = await published(db, slug)
    session = await load_session(db, request)
    # Opened with an invite, from this site's own page: the calendar joins Received on every device
    # of that invite. Another site sending a browser to this address cannot fill someone's list.
    own_page = request.headers.get("sec-fetch-site", "same-origin") == "same-origin"
    if session is not None and own_page:
        await received.remember(db, session, calendar)
    tracks = (await db.scalars(select(Track).where(Track.calendar_id == calendar.id))).all()
    return friend_view(calendar, tracks, calendar_zone(calendar, tz), utcnow())


async def rateable_track(
    db: AsyncSession, calendar: Calendar, day: int, zone: ZoneInfo, now: datetime
) -> Track:
    if day > calendar.day_count:
        raise AppError(404, "no_song", "There is no song on this day.")
    if now < unlock_at(calendar.start_date, day, zone):
        raise AppError(409, "not_open", "This day is not open yet.")
    track = await db.scalar(select(Track).where(Track.calendar_id == calendar.id, Track.day == day))
    if track is None:
        raise AppError(404, "no_song", "There is no song on this day.")
    return track


@router.get("/{slug}/manifest.webmanifest")
async def manifest(slug: str, request: Request, db: Db) -> JSONResponse:
    """Lets a friend put this one calendar on their home screen: it opens on the calendar itself,
    not on the site's landing page, which a single shared manifest could not do."""
    limit(request, "public_limiter")
    calendar = await published(db, slug)
    page = f"/c/{calendar.slug}"
    return JSONResponse(
        {
            "name": calendar.title,
            "short_name": calendar.title,
            "id": page,
            "start_url": page,
            "scope": page,
            "display": "standalone",
            "background_color": "#000000",
            "theme_color": "#000000",
            "icons": [
                {"src": "/icon-192.png", "sizes": "192x192", "type": "image/png"},
                {"src": "/icon-512.png", "sizes": "512x512", "type": "image/png"},
                {
                    "src": "/icon-maskable-512.png",
                    "sizes": "512x512",
                    "type": "image/png",
                    "purpose": "maskable",
                },
            ],
        },
        media_type="application/manifest+json",
    )


@router.get("/{slug}/ratings")
async def my_ratings(slug: str, request: Request, db: Db, keys: KeysDep) -> MyRatingsOut:
    limit(request, "public_limiter")
    calendar = await published(db, slug)
    token = listener_token(request)
    if token is None:
        return MyRatingsOut(ratings={})
    listener = listener_key(keys, token, calendar.id)
    return MyRatingsOut(ratings=await ratings.mine(db, calendar.id, listener))


@router.put("/{slug}/ratings/{day}", status_code=204)
async def rate(
    slug: str,
    day: DayPath,
    body: RatingIn,
    request: Request,
    response: Response,
    db: Db,
    keys: KeysDep,
    tz: TimezoneQuery = None,
) -> None:
    limit(request, "rating_limiter")
    calendar = await published(db, slug)
    now = utcnow()
    track = await rateable_track(db, calendar, day, calendar_zone(calendar, tz), now)
    token = listener_token(request)
    if token is None:
        # Each new browser is a new voice: cap how many one address can bring in.
        limit(request, "listener_limiter")
        token = new_listener_token()
        set_listener_cookie(response, token)
    await ratings.save(db, track.id, listener_key(keys, token, calendar.id), body.score, now)
    await db.commit()


@router.post("/{slug}/opens", status_code=204)
async def opened(
    slug: str, body: OpensIn, request: Request, db: Db, tz: TimezoneQuery = None
) -> None:
    """The friend's page reports each day once per browser. Nothing about the friend is kept:
    no cookie is set, and the address only feeds the rate limiter, in memory."""
    limit(request, "open_limiter")
    calendar = await published(db, slug)
    session = await load_session(db, request)
    if session is not None and await can_manage(db, session, calendar):
        # The creator checking their own calendar is not a friend opening it.
        return
    await opens.count(db, calendar, body.days, calendar_zone(calendar, tz), utcnow())
    await db.commit()


@router.get("/{slug}/reminders.ics")
async def reminders(
    slug: str,
    request: Request,
    db: Db,
    settings: SettingsDep,
    tz: TimezoneQuery = None,
    lang: Literal["en", "fr"] = "en",
) -> Response:
    limit(request, "public_limiter")
    calendar = await published(db, slug)
    body = ics.reminders(calendar, calendar_zone(calendar, tz), share_url(settings, calendar), lang)
    return Response(
        body,
        media_type="text/calendar",
        headers={"Content-Disposition": 'attachment; filename="advent-drops.ics"'},
    )


@router.post("/{slug}/report", status_code=204)
async def report(slug: str, body: ReportIn, request: Request, db: Db, keys: KeysDep) -> None:
    limit(request, "report_limiter")
    calendar = await published(db, slug)
    ip_hash = hmac.new(keys.ip_hash, client_ip(request).encode(), hashlib.sha256).hexdigest()
    db.add(
        Report(
            calendar_id=calendar.id,
            reason=body.reason,
            details=body.details,
            ip_hash=ip_hash,
            created_at=utcnow(),
        )
    )
    await db.commit()
