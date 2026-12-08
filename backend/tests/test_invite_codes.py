import json

import pytest

from app.config import BACKEND_DIR
from app.invites import codes

VECTORS = json.loads(
    (BACKEND_DIR.parent / "frontend" / "src" / "shared" / "invite-vectors.json").read_text()
)


@pytest.mark.parametrize("vector", VECTORS["valid"], ids=lambda vector: vector["raw"])
def test_shared_valid_vectors(vector: dict[str, str]) -> None:
    parsed = codes.parse(vector["raw"])
    assert parsed is not None
    assert (parsed.prefix, parsed.body, parsed.display) == (
        vector["prefix"],
        vector["body"],
        vector["display"],
    )


@pytest.mark.parametrize("raw", VECTORS["invalid"])
def test_shared_invalid_vectors(raw: str) -> None:
    assert codes.parse(raw) is None


def test_generated_codes_round_trip_and_carry_80_random_bits() -> None:
    seen = set()
    for _ in range(200):
        generated = codes.generate("NOEL")
        parsed = codes.parse(generated.display)
        assert parsed == generated
        assert len(generated.body) == codes.BODY_LENGTH
        seen.add(generated.body)
    assert len(seen) == 200
    assert len(codes.ALPHABET) ** codes.BODY_LENGTH == 2**80


def test_every_single_character_typo_is_caught() -> None:
    display = codes.generate("NOEL").display
    tail = display.replace("-", "")[-codes.TAIL_LENGTH :]
    for position in range(codes.TAIL_LENGTH):
        for replacement in codes.ALPHABET:
            if replacement == tail[position]:
                continue
            typo = tail[:position] + replacement + tail[position + 1 :]
            assert codes.parse(typo) is None, typo


def test_lookup_hmac_depends_on_key_and_ignores_prefix() -> None:
    body = codes.generate("NOEL").body
    assert codes.lookup_hmac(b"a" * 32, body) == codes.lookup_hmac(b"a" * 32, body)
    assert codes.lookup_hmac(b"a" * 32, body) != codes.lookup_hmac(b"b" * 32, body)
    with_prefix = codes.parse(f"NOEL-{body}{codes.check_char(body)}")
    without_prefix = codes.parse(f"{body}{codes.check_char(body)}")
    assert with_prefix is not None
    assert without_prefix is not None
    assert with_prefix.body == without_prefix.body
