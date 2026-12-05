import asyncio
import re
import sqlite3
from datetime import date
from pathlib import Path

import pytest

from app.cli import calendar_list, calendar_move, invite_create, invite_list, invite_revoke, migrate
from app.config import Settings
from app.db import create_engine, create_sessionmaker
from app.invites import service
from app.models import Calendar, utcnow
from tests.conftest import make_settings


@pytest.mark.parametrize(
    ("base_url", "warned"),
    [
        ("http://drops.example.com", True),
        ("https://drops.example.com", False),
        ("http://127.0.0.1:8010", False),
    ],
)
def test_invite_create_warns_when_the_link_cannot_sign_in(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], base_url: str, warned: bool
) -> None:
    settings = make_settings(tmp_path, public_base_url=base_url)
    migrate(settings)
    asyncio.run(invite_create(settings, "Michelle", 3, "NOEL", None))
    output = capsys.readouterr()
    assert f"Link: {base_url}/join#NOEL-" in output.out
    assert ("cannot sign anyone in" in output.err) is warned


def test_invite_revoke_marks_the_code_revoked(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    settings = make_settings(tmp_path)
    migrate(settings)
    asyncio.run(invite_create(settings, "Michelle", 3, "NOEL", None))
    asyncio.run(invite_revoke(settings, 1))
    assert "Invite #1 (Michelle) is revoked" in capsys.readouterr().out
    asyncio.run(invite_list(settings))
    assert "revoked" in capsys.readouterr().out
    with pytest.raises(SystemExit, match="No invite #9"):
        asyncio.run(invite_revoke(settings, 9))


async def made_with(settings: Settings, invite_id: int, title: str) -> None:
    """A calendar created with an invite, which takes one of its uses, as the studio does."""
    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            assert await service.consume_use(db, invite_id, utcnow())
            db.add(
                Calendar(
                    slug="AbCdEfGh1234",
                    invite_id=invite_id,
                    title=title,
                    from_name="John",
                    start_date=date(2026, 12, 1),
                    day_count=24,
                )
            )
            await db.commit()
    finally:
        await engine.dispose()


def holdings(settings: Settings) -> tuple[int, dict[str, int]]:
    """The invite the calendar is on, and how many calendars each invite can still create."""
    with sqlite3.connect(settings.database_path) as connection:
        (invite_id,) = connection.execute("SELECT invite_id FROM calendars").fetchone()
        left = dict(connection.execute("SELECT label, uses_left FROM invite_codes").fetchall())
    return invite_id, left


def test_calendar_move_puts_a_calendar_on_the_right_invite(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    settings = make_settings(tmp_path)
    migrate(settings)
    asyncio.run(invite_create(settings, "John", 3, "NOEL", None))
    asyncio.run(invite_create(settings, "Michelle", 1, "NOEL", None))
    asyncio.run(made_with(settings, 2, "Christmas songs"))
    capsys.readouterr()

    asyncio.run(calendar_list(settings))
    assert re.search(r"#1 +Christmas songs +Michelle \(#2\)", capsys.readouterr().out)

    asyncio.run(calendar_move(settings, 1, 1))
    assert "moved from invite #2 (Michelle) to invite #1 (John)" in capsys.readouterr().out
    # Michelle gets back the calendar it lent; John now counts it.
    assert holdings(settings) == (1, {"John": 2, "Michelle": 1})

    with pytest.raises(SystemExit, match="No calendar #9"):
        asyncio.run(calendar_move(settings, 9, 1))
    with pytest.raises(SystemExit, match="No invite #9"):
        asyncio.run(calendar_move(settings, 1, 9))
    asyncio.run(invite_revoke(settings, 2))
    with pytest.raises(SystemExit, match="revoked"):
        asyncio.run(calendar_move(settings, 1, 2))
    assert holdings(settings) == (1, {"John": 2, "Michelle": 1})
