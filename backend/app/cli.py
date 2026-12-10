import argparse
import asyncio
import base64
import getpass
import os
import secrets
import sqlite3
import sys
import time
from datetime import UTC, date, datetime
from datetime import time as day_time
from pathlib import Path

import pyotp
import segno
from argon2 import PasswordHasher
from pyotp.totp import TOTP

from app.config import BACKEND_DIR, Settings, keeps_secure_cookies
from app.db import sqlite_url
from app.setup_wizard import MIN_CHARACTERS


def load_settings() -> Settings:
    return Settings()  # type: ignore[call-arg]


def migrate(settings: Settings) -> None:
    from alembic import command
    from alembic.config import Config

    settings.database_path.parent.mkdir(parents=True, exist_ok=True)
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.attributes["configure_logger"] = False
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    config.set_main_option("sqlalchemy.url", sqlite_url(settings.database_path, driver=""))
    command.upgrade(config, "head")


def serve(settings: Settings) -> None:
    import uvicorn

    from app.logging_setup import logging_config

    migrate(settings)
    uvicorn.run(
        "app.main:create_app",
        factory=True,
        host="0.0.0.0",  # noqa: S104
        port=8000,
        workers=1,
        proxy_headers=False,
        server_header=False,
        log_config=logging_config(settings.log_level),
    )


def require_terminal() -> None:
    if not sys.stdout.isatty():
        raise SystemExit(
            "This command prints a secret. Run it in an interactive terminal "
            "(for example docker run --rm -it ...) so the value never lands in captured logs."
        )


def new_secrets() -> None:
    require_terminal()
    print(f"APP_SECRET={secrets.token_urlsafe(48)}")


def hash_password() -> None:
    require_terminal()
    password = getpass.getpass("Admin password: ")
    if len(password) < MIN_CHARACTERS:
        raise SystemExit(f"Use at least {MIN_CHARACTERS} characters.")
    if getpass.getpass("Same password again: ") != password:
        raise SystemExit("The two passwords differ.")
    encoded = base64.b64encode(PasswordHasher().hash(password).encode()).decode()
    print(f"ADMIN_PASSWORD_HASH={encoded}")


def totp_setup(svg: Path | None) -> None:
    require_terminal()
    secret = pyotp.random_base32()
    uri = TOTP(secret).provisioning_uri(name="admin", issuer_name="Advent Drops")
    qr = segno.make(uri, error="m")
    if svg:
        qr.save(str(svg), scale=6)
        print(f"QR code written to {svg} (delete it after scanning).")
    else:
        qr.terminal(compact=True)
    print(f"ADMIN_TOTP_SECRET={secret}")


async def invite_create(
    settings: Settings, label: str, uses: int, prefix: str, expires: date | None
) -> None:
    from app.config import Keys
    from app.db import create_engine, create_sessionmaker
    from app.invites import service

    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            expires_at = datetime.combine(expires, day_time(23, 59, 59), UTC) if expires else None
            invite, code = await service.create_invite(
                db, Keys.from_settings(settings), label, uses, prefix, expires_at
            )
            await db.commit()
    finally:
        await engine.dispose()
    print(f"Invite #{invite.id} ({label}): {uses} calendar(s)")
    print(f"Code: {code}")
    print(f"Link: {service.invite_link(settings, code)}")
    if not keeps_secure_cookies(settings.public_base_url):
        print(
            f"Warning: PUBLIC_BASE_URL is {settings.public_base_url}. Browsers keep the sign-in"
            " cookie only over https:// or on 127.0.0.1, so this link cannot sign anyone in."
            " Serve the site over https and set PUBLIC_BASE_URL to that address.",
            file=sys.stderr,
        )


async def invite_list(settings: Settings) -> None:
    from sqlalchemy import select

    from app.db import create_engine, create_sessionmaker
    from app.invites import service
    from app.models import InviteCode, utcnow

    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            invites = (await db.scalars(select(InviteCode).order_by(InviteCode.id))).all()
    finally:
        await engine.dispose()
    now = utcnow()
    for invite in invites:
        status = service.status_of(invite, now)
        print(
            f"#{invite.id:<4} {invite.label:<24} {invite.uses_left:>4}/{invite.max_uses:<4}"
            f" {status:<8} {invite.prefix}"
        )


async def invite_revoke(settings: Settings, invite_id: int) -> None:
    from app.db import create_engine, create_sessionmaker
    from app.models import InviteCode, utcnow

    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            invite = await db.get(InviteCode, invite_id)
            if invite is None:
                raise SystemExit(f"No invite #{invite_id}. See: invite list")
            if invite.revoked_at is None:
                invite.revoked_at = utcnow()
                await db.commit()
    finally:
        await engine.dispose()
    print(
        f"Invite #{invite.id} ({invite.label}) is revoked: it signs no one in and opens no"
        " calendar any more. Calendars made with it stay online; devices signed in with it keep"
        " only the calendars they created themselves."
    )


async def calendar_list(settings: Settings) -> None:
    from sqlalchemy import select

    from app.db import create_engine, create_sessionmaker
    from app.models import Calendar, InviteCode

    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            calendars = (await db.scalars(select(Calendar).order_by(Calendar.id))).all()
            rows = (await db.execute(select(InviteCode.id, InviteCode.label))).all()
    finally:
        await engine.dispose()
    labels = dict(rows)
    for calendar in calendars:
        invite = (
            f"{labels.get(calendar.invite_id, '?')} (#{calendar.invite_id})"
            if calendar.invite_id is not None
            else "no invite"
        )
        row = f"#{calendar.id:<4} {calendar.title:<32} {invite:<28} {calendar.status:<9}"
        print(f"{row} {calendar.slug}")


async def calendar_move(settings: Settings, calendar_id: int, invite_id: int) -> None:
    """Puts a calendar on another invite: the old invite gets its calendar back, the new one
    counts it. For a calendar made while the browser was signed in with the wrong invite."""
    from app.db import create_engine, create_sessionmaker
    from app.models import Calendar, InviteCode

    engine = create_engine(settings.database_path)
    try:
        async with create_sessionmaker(engine)() as db:
            calendar = await db.get(Calendar, calendar_id)
            if calendar is None:
                raise SystemExit(f"No calendar #{calendar_id}. See: calendar list")
            target = await db.get(InviteCode, invite_id)
            if target is None:
                raise SystemExit(f"No invite #{invite_id}. See: invite list")
            if target.revoked_at is not None:
                raise SystemExit(f"Invite #{target.id} ({target.label}) is revoked.")
            if calendar.invite_id == target.id:
                print(f"Calendar #{calendar.id} ({calendar.title}) is already on this invite.")
                return
            source = await db.get(InviteCode, calendar.invite_id) if calendar.invite_id else None
            if source is not None:
                source.uses_left = min(source.max_uses, source.uses_left + 1)
            target.uses_left = max(0, target.uses_left - 1)
            calendar.invite_id = target.id
            await db.commit()
    finally:
        await engine.dispose()
    origin = f"invite #{source.id} ({source.label})" if source is not None else "no invite"
    destination = f"invite #{target.id} ({target.label})"
    print(f"Calendar #{calendar.id} ({calendar.title}) moved from {origin} to {destination}.")
    for invite in (source, target):
        if invite is not None:
            print(
                f"  {invite.label}: {invite.uses_left}/{invite.max_uses} calendar(s) left to create"
            )


async def resolve_once(url: str, country: str) -> int:
    """Prints the lookup. Returns 1 when `health` finds a problem, 0 otherwise."""
    import json

    import httpx

    from app.resolver.health import health_problems, run_health_check
    from app.resolver.safe_http import SafeHttp, Throttle
    from app.resolver.service import Resolver
    from app.resolver.sources.spotify_api import SpotifyApi
    from app.resolver.sources.ytmusic import YouTubeMusic

    # Works without the site's settings; uses the optional Spotify key when the shell has it.
    client_id = os.environ.get("SPOTIFY_CLIENT_ID", "").strip()
    client_secret = os.environ.get("SPOTIFY_CLIENT_SECRET", "").strip()
    spotify = SpotifyApi(client_id, client_secret) if client_id and client_secret else None
    async with httpx.AsyncClient() as client:
        throttle = Throttle()
        resolver = Resolver(
            SafeHttp(client, throttle),
            YouTubeMusic(throttle),
            itunes_country=country,
            spotify_api=spotify,
        )
        if url == "health":
            report = await run_health_check(resolver)
            print(json.dumps(report, indent=2))
            problems = health_problems(report)
            for problem in problems:
                print(f"PROBLEM: {problem}", file=sys.stderr)
            return 1 if problems else 0
        print(json.dumps((await resolver.resolve_url(url)).to_payload(), indent=2))
        return 0


async def relink(settings: Settings, dry_run: bool) -> None:
    """Looks songs up again where a platform still has a search link, and keeps what is found."""
    import httpx
    from sqlalchemy import select

    from app.db import create_engine, create_sessionmaker
    from app.main import build_resolver
    from app.models import Track
    from app.resolver.learned import with_learned_links
    from app.resolver.service import ResolveError, store_resolved, upgraded_links

    engine = create_engine(settings.database_path)
    songs = gained = 0
    try:
        async with httpx.AsyncClient() as client, create_sessionmaker(engine)() as db:
            resolver = build_resolver(settings, client)
            for track in (await db.scalars(select(Track).order_by(Track.id))).all():
                if not any(link.get("badge") == "search" for link in track.links.values()):
                    continue
                try:
                    ref = await resolver.source_ref(track.source_url)
                    payload = (await resolver.resolve(ref)).to_payload()
                except ResolveError:
                    print(f"Song {track.id} ({track.artist} - {track.title}): not found again")
                    continue
                # Links creators pasted and that proved to be the song count too.
                learned = await with_learned_links(db, payload)
                links, found = upgraded_links(track.links, learned["links"])
                if found:
                    songs += 1
                    gained += len(found)
                    print(f"Song {track.id} ({track.artist} - {track.title}): {', '.join(found)}")
                if not dry_run:
                    track.links = links
                    await store_resolved(db, ref.cache_key, payload)
                    await db.commit()
    finally:
        await engine.dispose()
    print(f"{songs} song(s) {'would gain' if dry_run else 'gained'} {gained} link(s)")


def verify_backup(path: Path) -> int:
    """Opens a backup read-only, checks its integrity and returns the number of calendars."""
    try:
        copy = sqlite3.connect(f"file:{path}?mode=ro", uri=True)
        try:
            verdict = copy.execute("PRAGMA integrity_check").fetchone()
            if verdict is None or verdict[0] != "ok":
                raise RuntimeError(f"backup {path} failed its integrity check: {verdict}")
            return int(copy.execute("SELECT COUNT(*) FROM calendars").fetchone()[0])
        finally:
            copy.close()
    except sqlite3.Error as exc:
        raise RuntimeError(f"backup {path} cannot be read back: {exc}") from exc


def backup(settings: Settings, directory: Path, keep: int) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"advent-{datetime.now(UTC):%Y%m%d-%H%M%S}.db"
    source = sqlite3.connect(settings.database_path)
    destination = sqlite3.connect(target)
    try:
        with destination:
            source.backup(destination)
        # One self-contained file per copy: a WAL copy grows -wal and -shm files beside it that
        # would outlive it when it is pruned.
        destination.execute("PRAGMA journal_mode=DELETE")
    finally:
        source.close()
        destination.close()
    # A copy that cannot be read back must never push an older, good copy out of the rotation.
    verify_backup(target)
    for old in sorted(directory.glob("advent-*.db"))[:-keep]:
        for leftover in (old, Path(f"{old}-wal"), Path(f"{old}-shm")):
            leftover.unlink(missing_ok=True)
    return target


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    setup = commands.add_parser("setup", help="first run: ask a few questions, write .env")
    setup.add_argument("--env-file", type=Path, default=Path(".env"))
    setup.add_argument("--force", action="store_true", help="replace an existing file")
    commands.add_parser("serve", help="apply migrations, then run the web server")
    commands.add_parser("migrate", help="apply database migrations")
    commands.add_parser("new-secrets", help="print a fresh APP_SECRET value")
    commands.add_parser("hash-password", help="print ADMIN_PASSWORD_HASH for a password")
    totp = commands.add_parser("totp-setup", help="print ADMIN_TOTP_SECRET and its QR code")
    totp.add_argument("--svg", type=Path, help="write the QR code to this SVG file instead")

    invite = commands.add_parser("invite", help="manage invite codes")
    invite_commands = invite.add_subparsers(dest="invite_command", required=True)
    create = invite_commands.add_parser("create", help="create an invite code")
    create.add_argument("--label", required=True)
    create.add_argument("--uses", type=int, default=1, help="calendars it can create")
    create.add_argument("--prefix", default="NOEL", help="2 to 10 letters")
    create.add_argument("--expires", type=date.fromisoformat, help="last valid day, YYYY-MM-DD")
    invite_commands.add_parser("list", help="list invite codes")
    revoke = invite_commands.add_parser("revoke", help="revoke an invite code (see list for ids)")
    revoke.add_argument("id", type=int)

    calendar = commands.add_parser("calendar", help="list calendars, move one to another invite")
    calendar_commands = calendar.add_subparsers(dest="calendar_command", required=True)
    calendar_commands.add_parser("list", help="list calendars with their invite")
    move = calendar_commands.add_parser(
        "move", help="put a calendar on another invite (see calendar list and invite list)"
    )
    move.add_argument("id", type=int, help="the calendar")
    move.add_argument("--invite", type=int, required=True, help="the invite it should be on")

    resolve = commands.add_parser("resolve", help="resolve one song link and print every platform")
    resolve.add_argument("url")
    resolve.add_argument("--country", default="us")
    relink_parser = commands.add_parser(
        "relink", help="look up again songs that still have search links, keep the links found"
    )
    relink_parser.add_argument("--dry-run", action="store_true", help="print, change nothing")
    health = commands.add_parser("resolver-health", help="resolve three known songs")
    health.add_argument("--country", default="us")

    backup_parser = commands.add_parser("backup", help="copy the database to a backup file")
    backup_parser.add_argument("--dir", type=Path, default=Path("/backups"))
    backup_parser.add_argument("--keep", type=int, default=14)
    backup_parser.add_argument("--every-hours", type=float, help="repeat forever at this interval")

    args = parser.parse_args(argv)
    match args.command:
        case "setup":
            from app.setup_wizard import run_setup

            require_terminal()
            run_setup(args.env_file, force=args.force)
        case "new-secrets":
            new_secrets()
        case "hash-password":
            hash_password()
        case "totp-setup":
            totp_setup(args.svg)
        case "serve":
            serve(load_settings())
        case "migrate":
            migrate(load_settings())
        case "invite" if args.invite_command == "create":
            asyncio.run(
                invite_create(load_settings(), args.label, args.uses, args.prefix, args.expires)
            )
        case "invite" if args.invite_command == "revoke":
            asyncio.run(invite_revoke(load_settings(), args.id))
        case "invite":
            asyncio.run(invite_list(load_settings()))
        case "calendar" if args.calendar_command == "move":
            asyncio.run(calendar_move(load_settings(), args.id, args.invite))
        case "calendar":
            asyncio.run(calendar_list(load_settings()))
        case "resolve":
            asyncio.run(resolve_once(args.url, args.country))
        case "relink":
            asyncio.run(relink(load_settings(), args.dry_run))
        case "resolver-health":
            raise SystemExit(asyncio.run(resolve_once("health", args.country)))
        case "backup":
            settings = load_settings()
            while True:
                written = backup(settings, args.dir, args.keep)
                print(f"Backup written and verified: {written}", flush=True)
                if not args.every_hours:
                    break
                time.sleep(args.every_hours * 3600)


if __name__ == "__main__":
    main()
