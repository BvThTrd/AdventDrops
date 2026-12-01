import hashlib
import hmac
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.client_ip import client_ip
from app.auth.origin import require_same_origin
from app.core import ics
from app.core.rate_limit import SlidingWindowLimiter
from app.core.unlock import calendar_zone
from app.core.views import friend_view, share_url
from app.deps import Db, KeysDep, SettingsDep
from app.errors import AppError
from app.models import Calendar, Report, Track, utcnow
from app.schemas import FriendCalendarOut, ReportIn

router = APIRouter(prefix="/api/c", dependencies=[Depends(require_same_origin)])
TimezoneQuery = Annotated[str | None, Query(max_length=64)]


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
    tracks = (await db.scalars(select(Track).where(Track.calendar_id == calendar.id))).all()
    return friend_view(calendar, tracks, calendar_zone(calendar, tz), utcnow())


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
