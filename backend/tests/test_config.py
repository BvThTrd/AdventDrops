import base64
import ipaddress
import logging
from pathlib import Path

import pytest
from alembic import command
from alembic.config import Config
from pydantic import ValidationError

from app.config import BACKEND_DIR, Keys, keeps_secure_cookies
from app.db import sqlite_url
from tests.conftest import FAST_HASHER, make_settings


def test_password_hash_accepts_raw_and_base64(tmp_path: Path) -> None:
    raw = FAST_HASHER.hash("a long enough password")
    encoded = base64.b64encode(raw.encode()).decode()
    for value in (raw, encoded):
        settings = make_settings(tmp_path, admin_password_hash=value)
        assert settings.admin_password_hash.get_secret_value() == raw


@pytest.mark.parametrize(
    ("field", "value"),
    [
        ("admin_password_hash", "plaintext-password"),
        ("admin_totp_secret", "not base32!"),
        ("admin_totp_secret", "JBSWY3DP"),
        ("app_secret", "too-short"),
        ("public_base_url", "https://example.com/path"),
        ("public_base_url", "ftp://example.com"),
    ],
)
def test_invalid_settings_are_rejected(tmp_path: Path, field: str, value: str) -> None:
    with pytest.raises(ValidationError):
        make_settings(tmp_path, **{field: value})


def test_spotify_keys_are_optional_but_come_together(tmp_path: Path) -> None:
    unset = make_settings(tmp_path, spotify_client_id="", spotify_client_secret=" ")
    assert (unset.spotify_client_id, unset.spotify_client_secret) == (None, None)
    both = make_settings(tmp_path, spotify_client_id="a" * 32, spotify_client_secret="b" * 32)
    assert both.spotify_client_secret is not None
    assert both.spotify_client_secret.get_secret_value() == "b" * 32
    for half in ({"spotify_client_id": "a" * 32}, {"spotify_client_secret": "b" * 32}):
        with pytest.raises(ValidationError, match="SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET"):
            make_settings(tmp_path, **half)


def test_trusted_proxies_and_base_url_are_normalized(tmp_path: Path) -> None:
    settings = make_settings(
        tmp_path,
        trusted_proxy_ips="172.18.0.1, 10.0.0.0/8,2001:db8::1",
        public_base_url="https://drops.example.com/",
    )
    assert settings.trusted_proxy_ips == (
        ipaddress.ip_network("172.18.0.1/32"),
        ipaddress.ip_network("10.0.0.0/8"),
        ipaddress.ip_network("2001:db8::1/128"),
    )
    assert settings.public_base_url == "https://drops.example.com"


def test_derived_keys_are_distinct_and_stable(tmp_path: Path) -> None:
    settings = make_settings(tmp_path)
    keys, again = Keys.from_settings(settings), Keys.from_settings(settings)
    assert keys.invite_lookup == again.invite_lookup
    assert len({keys.invite_lookup, keys.pow_hmac, keys.ip_hash, keys.listener}) == 4


def test_migrations_match_models(tmp_path: Path) -> None:
    config = Config(str(BACKEND_DIR / "alembic.ini"))
    config.attributes["configure_logger"] = False
    config.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    config.set_main_option("sqlalchemy.url", sqlite_url(tmp_path / "migrated.db", driver=""))
    command.upgrade(config, "head")
    command.check(config)


@pytest.mark.parametrize(
    ("origin", "keeps"),
    [
        ("https://drops.example.com", True),
        ("http://127.0.0.1:8010", True),
        ("http://localhost:8000", True),
        ("http://[::1]:8000", True),
        ("http://advent.localhost", True),
        ("http://192.168.1.20:8010", False),
        ("http://devserver:8000", False),
    ],
)
def test_which_addresses_keep_secure_cookies(origin: str, keeps: bool) -> None:
    assert keeps_secure_cookies(origin) is keeps


def test_startup_warns_about_plain_http_addresses(
    tmp_path: Path, caplog: pytest.LogCaptureFixture
) -> None:
    from app.main import create_app

    caplog.set_level(logging.WARNING, logger="app.main")
    create_app(make_settings(tmp_path, public_base_url="http://192.168.1.20:8010"))
    assert "browsers will refuse the sign-in cookie" in caplog.text
    caplog.clear()
    create_app(make_settings(tmp_path, public_base_url="http://127.0.0.1:8010"))
    assert caplog.text == ""
