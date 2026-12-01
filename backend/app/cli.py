import argparse
import base64
import getpass
import secrets
import sqlite3
import sys
import time
from datetime import UTC, datetime
from pathlib import Path

import pyotp
import segno
from argon2 import PasswordHasher
from pyotp.totp import TOTP

from app.config import BACKEND_DIR, Settings
from app.db import sqlite_url

MIN_PASSWORD_LENGTH = 12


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
        log_config=logging_config(settings.log_level, settings.admin_path.get_secret_value()),
    )


def require_terminal() -> None:
    if not sys.stdout.isatty():
        raise SystemExit(
            "This command prints a secret. Run it in an interactive terminal "
            "(for example docker run --rm -it ...) so the value never lands in captured logs."
        )


def new_secrets() -> None:
    require_terminal()
    print(f"ADMIN_PATH={secrets.token_urlsafe(24)}")
    print(f"APP_SECRET={secrets.token_urlsafe(48)}")


def hash_password() -> None:
    require_terminal()
    password = getpass.getpass("Admin password: ")
    if len(password) < MIN_PASSWORD_LENGTH:
        raise SystemExit(f"Use at least {MIN_PASSWORD_LENGTH} characters.")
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


def backup(settings: Settings, directory: Path, keep: int) -> Path:
    directory.mkdir(parents=True, exist_ok=True)
    target = directory / f"advent-{datetime.now(UTC):%Y%m%d-%H%M%S}.db"
    source = sqlite3.connect(settings.database_path)
    destination = sqlite3.connect(target)
    try:
        with destination:
            source.backup(destination)
    finally:
        source.close()
        destination.close()
    for old in sorted(directory.glob("advent-*.db"))[:-keep]:
        old.unlink()
    return target


def main(argv: list[str] | None = None) -> None:
    parser = argparse.ArgumentParser(prog="python -m app.cli")
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("serve", help="apply migrations, then run the web server")
    commands.add_parser("migrate", help="apply database migrations")
    commands.add_parser("new-secrets", help="print fresh ADMIN_PATH and APP_SECRET values")
    commands.add_parser("hash-password", help="print ADMIN_PASSWORD_HASH for a password")
    totp = commands.add_parser("totp-setup", help="print ADMIN_TOTP_SECRET and its QR code")
    totp.add_argument("--svg", type=Path, help="write the QR code to this SVG file instead")

    backup_parser = commands.add_parser("backup", help="copy the database to a backup file")
    backup_parser.add_argument("--dir", type=Path, default=Path("/backups"))
    backup_parser.add_argument("--keep", type=int, default=14)
    backup_parser.add_argument("--every-hours", type=float, help="repeat forever at this interval")

    args = parser.parse_args(argv)
    match args.command:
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
        case "backup":
            settings = load_settings()
            while True:
                print(f"Backup written to {backup(settings, args.dir, args.keep)}", flush=True)
                if not args.every_hours:
                    break
                time.sleep(args.every_hours * 3600)


if __name__ == "__main__":
    main()
