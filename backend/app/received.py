"""Calendars someone shared with an invite's holder: opened with the invite, listed under Received
in My calendars on every device of that invite. Only the holder sees the list."""

from datetime import datetime

from sqlalchemy import delete, select
from sqlalchemy.dialects.sqlite import insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.creator_sessions import can_manage, live_invite
from app.models import Calendar, CalendarAccess, CreatorSession, ReceivedCalendar, utcnow


async def remember(db: AsyncSession, session: CreatorSession, calendar: Calendar) -> None:
    """Keeps the calendar for the session's invite, the last one opened first. The invite's own
    calendars, and those an edit link opened, are already in My calendars."""
    invite = await live_invite(db, session)
    if invite is None or await can_manage(db, session, calendar):
        return
    now = utcnow()
    await db.execute(
        insert(ReceivedCalendar)
        .values(invite_id=invite.id, calendar_id=calendar.id, opened_at=now)
        .on_conflict_do_update(
            index_elements=[ReceivedCalendar.invite_id, ReceivedCalendar.calendar_id],
            set_={"opened_at": now},
        )
    )
    await db.commit()


async def listed(db: AsyncSession, session: CreatorSession) -> list[tuple[Calendar, datetime]]:
    """The invite's received calendars that friends can open right now, newest first. One that is
    unpublished or disabled stays kept, and shows again once it is back."""
    invite = await live_invite(db, session)
    if invite is None:
        return []
    granted = select(CalendarAccess.calendar_id).where(CalendarAccess.session_id == session.id)
    rows = await db.execute(
        select(Calendar, ReceivedCalendar.opened_at)
        .join(ReceivedCalendar, ReceivedCalendar.calendar_id == Calendar.id)
        .where(
            ReceivedCalendar.invite_id == invite.id,
            Calendar.status == "published",
            Calendar.invite_id.is_distinct_from(invite.id),
            Calendar.id.not_in(granted),
        )
        .order_by(ReceivedCalendar.opened_at.desc())
    )
    return [(calendar, opened_at) for calendar, opened_at in rows.all()]


async def forget(db: AsyncSession, session: CreatorSession, slug: str) -> None:
    """Takes the calendar off the invite's list; opening its link again brings it back."""
    invite = await live_invite(db, session)
    if invite is None:
        return
    calendar_id = select(Calendar.id).where(Calendar.slug == slug).scalar_subquery()
    await db.execute(
        delete(ReceivedCalendar).where(
            ReceivedCalendar.invite_id == invite.id, ReceivedCalendar.calendar_id == calendar_id
        )
    )
    await db.commit()
