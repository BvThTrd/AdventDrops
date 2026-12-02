import asyncio
from pathlib import Path

import pytest

from app.cli import invite_create, migrate
from tests.conftest import make_settings


@pytest.mark.parametrize(
    ("base_url", "warned"),
    [
        ("http://drops.example.com", True),
        ("https://drops.example.com", False),
        ("http://127.0.0.1:8010", False),
    ],
)
def test_invite_create_warns_when_the_link_cannot_sign_in(
    tmp_path: Path, capsys: pytest.CaptureFixture[str], base_url: str, warned: bool
) -> None:
    settings = make_settings(tmp_path, public_base_url=base_url)
    migrate(settings)
    asyncio.run(invite_create(settings, "Alix", 3, "NOEL", None))
    output = capsys.readouterr()
    assert f"Link: {base_url}/join#NOEL-" in output.out
    assert ("cannot sign anyone in" in output.err) is warned
