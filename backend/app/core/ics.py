from datetime import UTC, datetime, time, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from icalendar import Calendar as ICalendar
from icalendar import Event

from app.models import Calendar

REMINDER_TIME = time(8, 0)
SUMMARIES = {"en": "Day {day}: {title}", "fr": "Jour {day} : {title}"}
DESCRIPTIONS = {"en": "Today's song is waiting: {url}", "fr": "La chanson du jour t'attend : {url}"}


def reminders(
    calendar: Calendar, zone: ZoneInfo, share_url: str, language: Literal["en", "fr"]
) -> bytes:
    """One short event per day at 08:00 in the friend's zone, written in UTC."""
    ical = ICalendar()
    ical.add("prodid", "-//Advent Drops//Reminders//EN")
    ical.add("version", "2.0")
    ical.add("x-wr-calname", calendar.title)
    stamp = datetime.now(UTC)
    for day in range(1, calendar.day_count + 1):
        local = datetime.combine(
            calendar.start_date + timedelta(days=day - 1), REMINDER_TIME, tzinfo=zone
        )
        start = local.astimezone(UTC)
        event = Event()
        event.add("uid", f"{calendar.slug}-{day}@advent-drops")
        event.add("dtstamp", stamp)
        event.add("dtstart", start)
        event.add("dtend", start + timedelta(minutes=15))
        event.add("summary", SUMMARIES[language].format(day=day, title=calendar.title))
        event.add("description", DESCRIPTIONS[language].format(url=share_url))
        event.add("url", share_url)
        ical.add_component(event)
    return ical.to_ical()
