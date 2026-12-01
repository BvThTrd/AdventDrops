import secrets
import string

SLUG_ALPHABET = string.ascii_letters + string.digits
SLUG_LENGTH = 12


def new_slug() -> str:
    """12 base62 characters, about 71 bits: share links cannot be enumerated."""
    return "".join(secrets.choice(SLUG_ALPHABET) for _ in range(SLUG_LENGTH))
