import base64
import contextlib
import getpass
import os
import secrets
import sys
from collections.abc import Callable
from pathlib import Path

import pyotp
import segno
from argon2 import PasswordHasher
from pyotp.totp import TOTP

from app.config import keeps_secure_cookies, site_origin

# Minimum length of the admin password.
MIN_CHARACTERS = 12
DEFAULT_PORT = "8000"
# Fixed in docker-compose.yml: a reverse proxy on the host reaches the app through this gateway.
DOCKER_GATEWAY = "172.31.250.1"

type Read = Callable[[str], str]
type Show = Callable[[str], None]


def render_env(
    *,
    port: str,
    public_base_url: str,
    itunes_country: str,
    password_hash: str,
    totp_secret: str,
    admin_path: str,
    app_secret: str,
) -> str:
    lines = [
        "# Written by the setup command. Keep this file private and back it up:",
        "# every invite code depends on APP_SECRET.",
        "APP_ENV=production",
        f"PORT={port}",
        f"PUBLIC_BASE_URL={public_base_url}",
        f"APP_SECRET={app_secret}",
        f"ADMIN_PATH={admin_path}",
        f"ADMIN_PASSWORD_HASH={password_hash}",
        f"ADMIN_TOTP_SECRET={totp_secret}",
        f"TRUSTED_PROXY_IPS={DOCKER_GATEWAY}",
        f"ITUNES_COUNTRY={itunes_country}",
        "# Uncomment if the app keeps restarting with 'exec ... operation not permitted'",
        "# (Docker inside LXC and some AppArmor hosts refuse no-new-privileges):",
        "# NO_NEW_PRIVILEGES=false",
    ]
    return "\n".join(lines) + "\n"


def write_private(path: Path, content: str) -> None:
    """Creates the file readable by its owner only, then gives it to the folder's owner."""
    descriptor = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_TRUNC, 0o600)
    with os.fdopen(descriptor, "w", encoding="utf-8", newline="\n") as handle:
        handle.write(content)
    if sys.platform != "win32" and os.geteuid() == 0:
        folder = path.parent.stat()
        # Some Docker Desktop bind mounts refuse chown; the host user can read the file there.
        with contextlib.suppress(PermissionError):
            os.chown(path, folder.st_uid, folder.st_gid)


def _public_address(value: str) -> str:
    origin = site_origin(value)
    if not keeps_secure_cookies(origin):
        raise ValueError(
            "browsers keep the sign-in cookie only over https:// or on 127.0.0.1. Use "
            "https://your-domain behind a reverse proxy, or http://127.0.0.1:<port> "
            "through an SSH tunnel"
        )
    return origin


def _port(value: str) -> str:
    if not value.strip().isdigit() or not 1 <= int(value) <= 65535:
        raise ValueError("a number between 1 and 65535")
    return str(int(value))


def _country(value: str) -> str:
    country = value.strip().lower()
    if len(country) != 2 or not country.isalpha() or not country.isascii():
        raise ValueError("two letters, for example us, ca or fr")
    return country


def _ask(read: Read, show: Show, question: str, default: str, check: Callable[[str], str]) -> str:
    while True:
        answer = read(f"{question} [{default}]: ").strip() or default
        try:
            return check(answer)
        except ValueError as exc:
            show(f"  {exc}")


def _ask_password(read_secret: Read, show: Show) -> str:
    while True:
        password = read_secret(f"Admin password ({MIN_CHARACTERS}+ characters): ")
        if len(password) < MIN_CHARACTERS:
            show(f"  Use at least {MIN_CHARACTERS} characters.")
        elif read_secret("Same password again: ") != password:
            show("  The two passwords differ.")
        else:
            return password


def _terminal_qr(uri: str) -> None:
    segno.make(uri, error="m").terminal(compact=True)


def run_setup(
    env_file: Path,
    *,
    force: bool = False,
    read: Read = input,
    read_secret: Read = getpass.getpass,
    show: Show = print,
    show_qr: Show = _terminal_qr,
) -> None:
    if env_file.exists() and not force:
        raise SystemExit(
            f"{env_file} already exists and every invite code depends on its APP_SECRET. "
            "Keep it, or run setup with --force to start over."
        )
    show("Advent Drops setup. Press Enter to keep the value in brackets.\n")
    port = _ask(read, show, "Port on this computer (listens on 127.0.0.1)", DEFAULT_PORT, _port)
    public_base_url = _ask(
        read, show, "Public address of the site", f"http://127.0.0.1:{port}", _public_address
    )
    itunes_country = _ask(read, show, "Apple Music country (two letters)", "us", _country)
    password = _ask_password(read_secret, show)

    totp = TOTP(pyotp.random_base32())
    show("\nScan this QR code with your authenticator app:")
    show_qr(totp.provisioning_uri(name="admin", issuer_name="Advent Drops"))
    while not totp.verify(read("Type the 6-digit code it shows now: ").strip(), valid_window=1):
        show("  That code does not match. Check the app and try again.")

    admin_path = secrets.token_urlsafe(24)
    hashed = base64.b64encode(PasswordHasher().hash(password).encode()).decode()
    write_private(
        env_file,
        render_env(
            port=port,
            public_base_url=public_base_url,
            itunes_country=itunes_country,
            password_hash=hashed,
            totp_secret=totp.secret,
            admin_path=admin_path,
            app_secret=secrets.token_urlsafe(48),
        ),
    )
    admin_url = f"{public_base_url}/{admin_path}/"
    show(f"\nSaved to {env_file}.")
    show(f"Admin page (save it in your password manager): {admin_url}")
    show("Next: docker compose up -d")
