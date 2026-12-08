import base64
import binascii
import ipaddress
from dataclasses import dataclass
from pathlib import Path
from typing import Annotated, Literal, Self
from urllib.parse import urlsplit

from cryptography.fernet import Fernet
from cryptography.hazmat.primitives import hashes
from cryptography.hazmat.primitives.kdf.hkdf import HKDF
from pydantic import Field, SecretStr, field_validator, model_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict

IpNetwork = ipaddress.IPv4Network | ipaddress.IPv6Network

BACKEND_DIR = Path(__file__).resolve().parent.parent
ARGON2ID_PREFIX = "$argon2id$"
ADMIN_PREFIX = "/admin"


def site_origin(value: str) -> str:
    """'https://drops.example.com/' -> 'https://drops.example.com'; anything else is refused."""
    parts = urlsplit(value.strip())
    if (
        parts.scheme not in {"http", "https"}
        or not parts.netloc
        or parts.query
        or parts.fragment
        or parts.path not in {"", "/"}
    ):
        raise ValueError("must be an origin such as https://drops.example.com")
    return f"{parts.scheme}://{parts.netloc}"


def keeps_secure_cookies(origin: str) -> bool:
    """Browsers store Secure cookies over https, and over plain http only on a loopback address."""
    parts = urlsplit(origin)
    host = (parts.hostname or "").lower()
    return (
        parts.scheme == "https"
        or host in {"127.0.0.1", "localhost", "::1"}
        or host.endswith(".localhost")
    )


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", extra="ignore", frozen=True)

    app_env: Literal["production", "development", "test"] = "production"
    app_secret: SecretStr = Field(min_length=32)
    public_base_url: str
    admin_password_hash: SecretStr
    admin_totp_secret: SecretStr
    trusted_proxy_ips: Annotated[tuple[IpNetwork, ...], NoDecode] = ()
    database_path: Path = BACKEND_DIR / "data" / "advent.db"
    static_dir: Path = BACKEND_DIR / "static"
    lookup_daily_quota: int = Field(default=150, ge=1, le=10_000)
    itunes_country: str = Field(default="us", pattern=r"^[a-z]{2}$")
    songlink_page_enabled: bool = False
    # Optional: a Spotify developer app (its owner needs Premium), so Spotify's search comes first.
    spotify_client_id: str | None = None
    spotify_client_secret: SecretStr | None = None
    log_level: Literal["DEBUG", "INFO", "WARNING", "ERROR"] = "INFO"

    @field_validator("trusted_proxy_ips", mode="before")
    @classmethod
    def _parse_networks(cls, value: object) -> object:
        if isinstance(value, str):
            return tuple(
                ipaddress.ip_network(part.strip(), strict=False)
                for part in value.split(",")
                if part.strip()
            )
        return value

    @field_validator("public_base_url")
    @classmethod
    def _check_base_url(cls, value: str) -> str:
        return site_origin(value)

    @field_validator("spotify_client_id", "spotify_client_secret", mode="before")
    @classmethod
    def _blank_is_unset(cls, value: object) -> object:
        # Compose passes an optional key it does not have as an empty string.
        raw = value.get_secret_value() if isinstance(value, SecretStr) else value
        return None if isinstance(raw, str) and not raw.strip() else value

    @model_validator(mode="after")
    def _spotify_keys_come_together(self) -> Self:
        if (self.spotify_client_id is None) != (self.spotify_client_secret is None):
            raise ValueError("set both SPOTIFY_CLIENT_ID and SPOTIFY_CLIENT_SECRET, or neither")
        return self

    @field_validator("admin_password_hash", mode="before")
    @classmethod
    def _decode_password_hash(cls, value: object) -> object:
        # Compose and Portainer interpolate "$" in env values, so the CLI prints the
        # hash base64-encoded; a raw argon2id string is accepted too.
        raw = value.get_secret_value() if isinstance(value, SecretStr) else value
        if isinstance(raw, str) and not raw.startswith(ARGON2ID_PREFIX):
            try:
                raw = base64.b64decode(raw, validate=True).decode("ascii")
            except (binascii.Error, UnicodeDecodeError) as exc:
                raise ValueError(
                    "must be an argon2id hash (see the hash-password command)"
                ) from exc
        if not isinstance(raw, str) or not raw.startswith(ARGON2ID_PREFIX):
            raise ValueError("must be an argon2id hash (see the hash-password command)")
        return raw

    @field_validator("admin_totp_secret")
    @classmethod
    def _check_totp_secret(cls, value: SecretStr) -> SecretStr:
        secret = value.get_secret_value().upper()
        try:
            decoded = base64.b32decode(secret + "=" * (-len(secret) % 8))
        except binascii.Error as exc:
            raise ValueError("must be a base32 TOTP secret (see the totp-setup command)") from exc
        if len(decoded) < 16:
            raise ValueError("must hold at least 128 bits (see the totp-setup command)")
        return SecretStr(secret)

    @property
    def admin_prefix(self) -> str:
        return ADMIN_PREFIX

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"


@dataclass(frozen=True)
class Keys:
    invite_lookup: bytes
    invite_fernet: Fernet
    pow_hmac: bytes
    ip_hash: bytes
    listener: bytes

    @classmethod
    def from_settings(cls, settings: Settings) -> "Keys":
        secret = settings.app_secret.get_secret_value().encode()
        return cls(
            invite_lookup=_derive(secret, "invite-lookup"),
            invite_fernet=Fernet(base64.urlsafe_b64encode(_derive(secret, "invite-encryption"))),
            pow_hmac=_derive(secret, "proof-of-work"),
            ip_hash=_derive(secret, "ip-hash"),
            listener=_derive(secret, "listener"),
        )


def _derive(secret: bytes, purpose: str) -> bytes:
    hkdf = HKDF(
        algorithm=hashes.SHA256(), length=32, salt=None, info=f"advent-drops/{purpose}".encode()
    )
    return hkdf.derive(secret)
