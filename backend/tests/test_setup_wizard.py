import os
import stat
import sys
from collections.abc import Iterator
from pathlib import Path

import pyotp
import pytest
from argon2 import PasswordHasher
from pyotp.totp import TOTP

from app.config import Settings
from app.setup_wizard import DOCKER_GATEWAY, run_setup

PASSWORD = "correct horse battery"


def read_env(path: Path) -> dict[str, str]:
    pairs = [
        line.split("=", 1)
        for line in path.read_text().splitlines()
        if line and not line.startswith("#")
    ]
    return {key.lower(): value for key, value in pairs}


class Terminal:
    """Scripted answers; the TOTP code is computed from the QR payload like a phone would."""

    def __init__(
        self, answers: list[str], passwords: list[str], codes: list[str] | None = None
    ) -> None:
        self.answers: Iterator[str] = iter(answers)
        self.passwords: Iterator[str] = iter(passwords)
        self.codes: Iterator[str] = iter(codes or [])
        self.uri = ""
        self.shown: list[str] = []

    def read(self, prompt: str) -> str:
        if "6-digit" in prompt:
            return next(self.codes, None) or TOTP(pyotp.parse_uri(self.uri).secret).now()
        return next(self.answers)

    def read_secret(self, prompt: str) -> str:
        return next(self.passwords)

    def show(self, text: str) -> None:
        self.shown.append(text)

    def show_qr(self, uri: str) -> None:
        self.uri = uri


def run(terminal: Terminal, env_file: Path, force: bool = False) -> None:
    run_setup(
        env_file,
        force=force,
        read=terminal.read,
        read_secret=terminal.read_secret,
        show=terminal.show,
        show_qr=terminal.show_qr,
    )


def test_setup_writes_settings_the_server_accepts(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    terminal = Terminal(["9000", "https://drops.example.com/", "CA"], [PASSWORD, PASSWORD])
    run(terminal, env_file)

    values = read_env(env_file)
    settings = Settings.model_validate(values)
    assert settings.public_base_url == "https://drops.example.com"
    assert settings.itunes_country == "ca"
    assert values["port"] == "9000"
    assert values["trusted_proxy_ips"] == DOCKER_GATEWAY
    assert PasswordHasher().verify(settings.admin_password_hash.get_secret_value(), PASSWORD)
    assert pyotp.parse_uri(terminal.uri).secret == settings.admin_totp_secret.get_secret_value()
    assert PASSWORD not in env_file.read_text()
    assert env_file.read_text().isascii()
    assert "# NO_NEW_PRIVILEGES=false" in env_file.read_text()
    admin_line = next(line for line in terminal.shown if "Admin page" in line)
    assert f"https://drops.example.com/{settings.admin_path.get_secret_value()}/" in admin_line
    if sys.platform != "win32":
        assert stat.S_IMODE(os.stat(env_file).st_mode) == 0o600


def test_defaults_and_retries(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    terminal = Terminal(
        ["abc", "70000", "", "ftp://nope", "", "canada", ""],
        ["short", PASSWORD, "different password", PASSWORD, PASSWORD],
        codes=["000000"],
    )
    run(terminal, env_file)
    values = read_env(env_file)
    assert values["port"] == "8000"
    assert values["public_base_url"] == "http://127.0.0.1:8000"
    assert values["itunes_country"] == "us"
    shown = "\n".join(terminal.shown)
    for message in (
        "between 1 and 65535",
        "must be an origin",
        "two letters",
        "at least 12 characters",
        "passwords differ",
        "does not match",
    ):
        assert message in shown


def test_never_overwrites_without_force(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    env_file.write_text("APP_SECRET=keep-me\n")
    with pytest.raises(SystemExit, match="already exists"):
        run(Terminal([], []), env_file)
    assert env_file.read_text() == "APP_SECRET=keep-me\n"
    run(Terminal(["", "", ""], [PASSWORD, PASSWORD]), env_file, force=True)
    assert "keep-me" not in env_file.read_text()


def test_the_default_address_follows_the_port(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    run(Terminal(["9000", "", ""], [PASSWORD, PASSWORD]), env_file)
    values = read_env(env_file)
    assert values["port"] == "9000"
    assert values["public_base_url"] == "http://127.0.0.1:9000"


def test_refuses_addresses_that_cannot_keep_the_session(tmp_path: Path) -> None:
    env_file = tmp_path / ".env"
    terminal = Terminal(["8010", "http://192.168.1.20:8010", "", ""], [PASSWORD, PASSWORD])
    run(terminal, env_file)
    assert any("only over https://" in line for line in terminal.shown)
    assert read_env(env_file)["public_base_url"] == "http://127.0.0.1:8010"
