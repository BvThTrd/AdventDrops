import re
from datetime import date, datetime
from typing import Annotated, Literal, Self

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, model_validator

from app.auth.pow import MAX_DIFFICULTY
from app.core.unlock import zone_or_none
from app.invites.service import MAX_USES_PER_INVITE, InviteStatus
from app.resolver.types import Badge, Platform

HEX64 = r"^[0-9a-f]{64}$"
FIRST_START_DATE = date(2024, 1, 1)
LAST_START_DATE = date(2100, 1, 1)
_CONTROL = re.compile(r"[\x00-\x09\x0b-\x1f\x7f]")


def _single_line(value: str) -> str:
    if _CONTROL.search(value) or "\n" in value:
        raise ValueError("only plain text on one line")
    return value


def _multi_line(value: str) -> str:
    value = value.replace("\r\n", "\n").replace("\r", "\n")
    if _CONTROL.search(value):
        raise ValueError("only plain text")
    return value


SingleLine = Annotated[str, AfterValidator(_single_line)]
MultiLine = Annotated[str, AfterValidator(_multi_line)]
Layout = Literal["scrambled", "ordered"]
UnlockMode = Literal["local", "fixed"]


class RequestModel(BaseModel):
    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)


class PowSolution(RequestModel):
    algorithm: Literal["SHA-256"]
    challenge: str = Field(pattern=HEX64)
    number: int = Field(ge=0, le=MAX_DIFFICULTY)
    salt: str = Field(min_length=8, max_length=200)
    signature: str = Field(pattern=HEX64)


class PowChallengeOut(BaseModel):
    algorithm: str
    challenge: str
    maxnumber: int
    salt: str
    signature: str


class JoinIn(RequestModel):
    code: str = Field(min_length=1, max_length=64)
    pow: PowSolution
    # Set once the person said yes to leaving the invite this browser already uses.
    switch: bool = False


class SessionOut(BaseModel):
    active: bool
    can_create: bool = False
    uses_left: int = 0
    has_invite: bool = False


class InviteCodeOut(BaseModel):
    code: str
    link: str


class AdminLoginIn(RequestModel):
    password: str = Field(min_length=1, max_length=200)
    code: str = Field(pattern=r"^[0-9]{6}$")


class AdminSessionOut(BaseModel):
    active: bool


class AdminInviteIn(RequestModel):
    label: SingleLine = Field(min_length=1, max_length=80)
    uses: int = Field(ge=1, le=MAX_USES_PER_INVITE)
    prefix: str = Field(default="NOEL", pattern=r"^[A-Za-z]{2,10}$")
    expires: date | None = None


class AdminInviteOut(BaseModel):
    id: int
    label: str
    prefix: str
    max_uses: int
    uses_left: int
    status: InviteStatus
    expires_at: datetime | None
    created_at: datetime
    last_used_at: datetime | None
    calendars: int


CalendarStatus = Literal["draft", "published", "disabled"]


class AdminCalendarOut(BaseModel):
    id: int
    slug: str
    title: str
    from_name: str
    invite_id: int | None
    invite_label: str | None
    status: CalendarStatus
    start_date: date
    day_count: int
    track_count: int
    open_reports: int
    share_url: str
    created_at: datetime
    published_at: datetime | None


class AdminOverviewOut(BaseModel):
    """Site-wide counts as they stand now. Opens carry no dates, so there is no history here."""

    calendars_published: int
    calendars_draft: int
    calendars_disabled: int
    songs: int
    opens: int
    ratings: int
    open_reports: int
    invites_active: int
    invites_low: int


class AdminReportOut(BaseModel):
    id: int
    reason: str
    details: str
    created_at: datetime


class AdminInviteCreatedOut(BaseModel):
    invite: AdminInviteOut
    code: str
    link: str


class EditExchangeIn(RequestModel):
    token: str = Field(min_length=1, max_length=64)
    pow: PowSolution


class EditExchangeOut(BaseModel):
    calendar_id: int


def _check_dates_and_zone(start_date: date | None, mode: str | None, zone: str | None) -> None:
    if start_date is not None and not FIRST_START_DATE <= start_date <= LAST_START_DATE:
        raise ValueError("start_date is out of range")
    if mode == "fixed" and zone_or_none(zone) is None:
        raise ValueError("fixed_tz must be a valid IANA time zone")


class CalendarIn(RequestModel):
    title: SingleLine = Field(min_length=1, max_length=80)
    from_name: SingleLine = Field(min_length=1, max_length=60)
    message: MultiLine = Field(default="", max_length=600)
    start_date: date
    day_count: int = Field(default=24, ge=1, le=31)
    layout: Layout = "scrambled"
    unlock_mode: UnlockMode = "local"
    fixed_tz: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        _check_dates_and_zone(self.start_date, self.unlock_mode, self.fixed_tz)
        if self.unlock_mode == "local":
            self.fixed_tz = None
        return self


class CalendarPatch(RequestModel):
    title: SingleLine | None = Field(default=None, min_length=1, max_length=80)
    from_name: SingleLine | None = Field(default=None, min_length=1, max_length=60)
    message: MultiLine | None = Field(default=None, max_length=600)
    start_date: date | None = None
    day_count: int | None = Field(default=None, ge=1, le=31)
    layout: Layout | None = None
    unlock_mode: UnlockMode | None = None
    fixed_tz: str | None = Field(default=None, max_length=64)

    @model_validator(mode="after")
    def _consistent(self) -> Self:
        _check_dates_and_zone(self.start_date, None, None)
        return self


class TrackAddIn(RequestModel):
    url: str = Field(min_length=1, max_length=500)


class TrackPatch(RequestModel):
    note: MultiLine | None = Field(default=None, max_length=280)
    pinned: bool | None = None
    title: SingleLine | None = Field(default=None, min_length=1, max_length=200)
    artist: SingleLine | None = Field(default=None, min_length=1, max_length=200)
    links: dict[Platform, Annotated[str, Field(max_length=500)]] | None = None


class ReportIn(RequestModel):
    reason: Literal["spam", "abuse", "copyright", "other"]
    details: MultiLine = Field(default="", max_length=500)


class RatingIn(RequestModel):
    score: int = Field(ge=1, le=5, strict=True)


class OpensIn(RequestModel):
    """Days this browser opened that were not counted yet."""

    days: list[Annotated[int, Field(ge=1, le=31, strict=True)]] = Field(min_length=1, max_length=31)


class OrderItem(RequestModel):
    track_id: int
    day: int | None = Field(default=None, ge=1, le=31)


class OrderIn(RequestModel):
    days: list[OrderItem] = Field(max_length=200)


class LinkOut(BaseModel):
    url: str
    badge: Badge
    method: str


class TrackOut(BaseModel):
    id: int
    day: int | None
    pinned: bool
    source_url: str
    source_platform: str
    title: str
    artist: str
    artwork_url: str | None
    duration_ms: int | None
    note: str
    links: dict[str, LinkOut]


class ReceivedCalendarOut(BaseModel):
    slug: str
    title: str
    from_name: str
    start_date: date
    day_count: int
    opened_at: datetime


class CalendarOut(BaseModel):
    id: int
    slug: str
    title: str
    from_name: str
    message: str
    start_date: date
    day_count: int
    layout: Layout
    unlock_mode: UnlockMode
    fixed_tz: str | None
    status: Literal["draft", "published", "disabled"]
    created_at: datetime
    published_at: datetime | None
    share_url: str
    has_edit_link: bool
    track_count: int
    placed_count: int


class CalendarEditorOut(CalendarOut):
    tracks: list[TrackOut]


class PublishOut(BaseModel):
    calendar: CalendarOut
    edit_url: str | None


class EditLinkOut(BaseModel):
    edit_url: str


class PublicLink(BaseModel):
    url: str
    badge: Badge


class PublicTrack(BaseModel):
    title: str
    artist: str
    artwork_url: str | None
    duration_ms: int | None
    note: str
    links: dict[str, PublicLink]
    embeds: dict[str, str]
    songlink_url: str | None


class LockedTile(BaseModel):
    """Carries no song field at all: a locked day cannot leak its title, artist or cover.
    `booked` only says whether the creator has picked a song for that day yet."""

    day: int
    state: Literal["locked"] = "locked"
    unlock_at: datetime
    booked: bool


class UnlockedTile(BaseModel):
    day: int
    state: Literal["unlocked"] = "unlocked"
    unlock_at: datetime
    track: PublicTrack | None


Tile = Annotated[LockedTile | UnlockedTile, Field(discriminator="state")]


class FriendCalendarOut(BaseModel):
    slug: str
    title: str
    from_name: str
    message: str
    layout: Layout
    day_count: int
    start_date: date
    timezone: str
    server_now: datetime
    tiles: list[Tile]


class MyRatingsOut(BaseModel):
    """This browser's own scores, keyed by day."""

    ratings: dict[int, int]


class ScoreStats(BaseModel):
    count: int
    average: float | None
    distribution: list[int]


class TrackStatsOut(ScoreStats):
    track_id: int
    opens: int


class CalendarStatsOut(BaseModel):
    """What the creator sees: how often each song was opened, counts and averages, never who."""

    opens: int
    listeners: int
    overall: ScoreStats
    tracks: list[TrackStatsOut]
