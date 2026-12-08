import hmac
import re
import secrets
from dataclasses import dataclass
from hashlib import sha256

ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ"
BODY_LENGTH = 16
TAIL_LENGTH = BODY_LENGTH + 1
MAX_PREFIX_LENGTH = 10
PREFIX_RE = re.compile(r"[A-Z]{2,10}")
_ALIASES = str.maketrans({"I": "1", "L": "1", "O": "0"})
_SEPARATORS = re.compile(r"[^A-Za-z0-9]")


@dataclass(frozen=True)
class ParsedCode:
    prefix: str
    body: str

    @property
    def display(self) -> str:
        parts = [self.prefix] if self.prefix else []
        parts += [self.body[i : i + 4] for i in range(0, BODY_LENGTH, 4)]
        parts.append(check_char(self.body))
        return "-".join(parts)


def check_char(body: str) -> str:
    """Luhn mod 32 over the Crockford alphabet: catches every single-character typo."""
    total = 0
    factor = 2
    for char in reversed(body):
        addend = factor * ALPHABET.index(char)
        total += addend // 32 + addend % 32
        factor = 1 if factor == 2 else 2
    return ALPHABET[(32 - total % 32) % 32]


def generate(prefix: str) -> ParsedCode:
    body = "".join(secrets.choice(ALPHABET) for _ in range(BODY_LENGTH))
    return ParsedCode(prefix=prefix, body=body)


def parse(raw: str) -> ParsedCode | None:
    """Accepts any spacing or case; the prefix is decorative and never part of the secret."""
    cleaned = _SEPARATORS.sub("", raw).upper()
    if not TAIL_LENGTH <= len(cleaned) <= TAIL_LENGTH + MAX_PREFIX_LENGTH:
        return None
    prefix = cleaned[:-TAIL_LENGTH]
    tail = cleaned[-TAIL_LENGTH:].translate(_ALIASES)
    if prefix and not PREFIX_RE.fullmatch(prefix):
        return None
    if any(char not in ALPHABET for char in tail):
        return None
    body, check = tail[:BODY_LENGTH], tail[BODY_LENGTH]
    if check_char(body) != check:
        return None
    return ParsedCode(prefix=prefix, body=body)


def lookup_hmac(key: bytes, body: str) -> str:
    return hmac.new(key, body.encode(), sha256).hexdigest()
