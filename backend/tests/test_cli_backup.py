import sqlite3
from pathlib import Path

import pytest

from app.cli import backup, migrate, verify_backup
from tests.conftest import make_settings


def test_backup_is_verified_and_counts_calendars(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    migrate(settings)
    written = backup(settings, tmp_path / "backups", keep=14)
    assert written.exists()
    assert verify_backup(written) == 0


def test_backup_keeps_only_the_newest_copies(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    migrate(settings)
    directory = tmp_path / "backups"
    directory.mkdir()
    for name in ("advent-20200101-000000.db", "advent-20200102-000000.db"):
        (directory / name).write_bytes(b"old")
    backup(settings, directory, keep=2)
    names = sorted(path.name for path in directory.glob("advent-*.db"))
    assert len(names) == 2
    assert "advent-20200101-000000.db" not in names


def test_an_unreadable_backup_is_refused(tmp_path: Path) -> None:
    broken = tmp_path / "advent-broken.db"
    broken.write_bytes(b"this is not a database" * 100)
    with pytest.raises(RuntimeError, match="cannot be read back"):
        verify_backup(broken)


def test_a_backup_without_the_calendars_table_is_refused(tmp_path: Path) -> None:
    empty = tmp_path / "advent-empty.db"
    sqlite3.connect(empty).close()
    with pytest.raises(RuntimeError, match="cannot be read back"):
        verify_backup(empty)


def test_a_failed_check_does_not_prune_good_copies(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)  # no migrate: the copy has no calendars table
    sqlite3.connect(settings.database_path).close()
    directory = tmp_path / "backups"
    directory.mkdir()
    good = directory / "advent-20200101-000000.db"
    good.write_bytes(b"good")
    with pytest.raises(RuntimeError):
        backup(settings, directory, keep=1)
    assert good.exists()


def test_a_copy_is_one_file_and_pruning_takes_the_leftovers_of_old_copies(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    migrate(settings)
    # The live database runs in WAL mode, and so would an unconverted copy of it.
    with sqlite3.connect(settings.database_path) as live:
        live.execute("PRAGMA journal_mode=WAL")
    directory = tmp_path / "backups"
    directory.mkdir()
    for suffix in ("", "-wal", "-shm"):
        (directory / f"advent-20200101-000000.db{suffix}").write_bytes(b"old")
    written = backup(settings, directory, keep=1)
    assert sorted(path.name for path in directory.iterdir()) == [written.name]
