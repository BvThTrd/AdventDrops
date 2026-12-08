from collections.abc import AsyncIterator

import httpx
import pytest
import respx

from app.resolver import safe_http
from app.resolver.safe_http import BlockedRequest, SafeHttp, Throttle
from tests.resolver_helpers import public_dns


@pytest.fixture(autouse=True)
def no_throttle(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(safe_http, "MIN_INTERVAL_SECONDS", {})
    monkeypatch.setattr(safe_http, "DEFAULT_INTERVAL_SECONDS", 0)


@pytest.fixture
async def http() -> AsyncIterator[SafeHttp]:
    async with httpx.AsyncClient() as client:
        yield SafeHttp(client, resolve=public_dns)


@pytest.mark.parametrize(
    "url",
    [
        "http://api.deezer.com/track/1",
        "https://evil.example/x",
        "https://api.deezer.com:8443/track/1",
        "https://user:pass@api.deezer.com/track/1",
        "https://169.254.169.254/latest/meta-data",
        "file:///etc/passwd",
    ],
)
async def test_refuses_anything_but_listed_https_hosts(http: SafeHttp, url: str) -> None:
    with respx.mock(assert_all_called=False) as mock:
        mock.route().respond(200)
        with pytest.raises(BlockedRequest):
            await http.get(url)


@pytest.mark.parametrize("address", ["127.0.0.1", "10.0.0.5", "169.254.169.254", "::1", "fc00::1"])
async def test_refuses_hosts_that_resolve_to_private_addresses(address: str) -> None:
    async def rebinding_dns(host: str) -> list[str]:
        return ["93.184.216.34", address]

    async with httpx.AsyncClient() as client:
        http = SafeHttp(client, resolve=rebinding_dns)
        with respx.mock(assert_all_called=False) as mock:
            mock.get("https://api.deezer.com/track/1").respond(200, json={})
            with pytest.raises(BlockedRequest):
                await http.get("https://api.deezer.com/track/1")


async def test_every_redirect_hop_is_checked(http: SafeHttp) -> None:
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://tidal.com/browse/track/1").respond(
            301, headers={"location": "https://169.254.169.254/latest/meta-data"}
        )
        metadata = mock.get("https://169.254.169.254/latest/meta-data").respond(200)
        with pytest.raises(BlockedRequest):
            await http.get("https://tidal.com/browse/track/1")
        assert not metadata.called


async def test_follows_a_few_redirects_on_listed_hosts(http: SafeHttp) -> None:
    with respx.mock() as mock:
        mock.get("https://tidal.com/browse/track/1").respond(301, headers={"location": "/track/1"})
        mock.get("https://tidal.com/track/1").respond(200, text="<html>ok</html>")
        assert await http.get_text("https://tidal.com/browse/track/1") == "<html>ok</html>"


async def test_redirect_loops_and_errors_stop(http: SafeHttp) -> None:
    with respx.mock() as mock:
        mock.get("https://tidal.com/a").respond(302, headers={"location": "/a"})
        mock.get("https://tidal.com/missing").respond(404)
        with pytest.raises(BlockedRequest, match="too many redirects"):
            await http.get("https://tidal.com/a")
        with pytest.raises(BlockedRequest, match="404"):
            await http.get("https://tidal.com/missing")


async def test_credentials_never_follow_a_redirect(http: SafeHttp) -> None:
    with respx.mock() as mock:
        mock.get("https://api.spotify.com/v1/search").respond(
            302, headers={"location": "https://api.deezer.com/elsewhere"}
        )
        mock.post("https://accounts.spotify.com/api/token").respond(
            302, headers={"location": "https://api.deezer.com/elsewhere"}
        )
        with pytest.raises(BlockedRequest, match="redirected"):
            await http.get(
                "https://api.spotify.com/v1/search", headers={"Authorization": "Bearer t"}
            )
        with pytest.raises(BlockedRequest):
            await http.post_form(
                "https://accounts.spotify.com/api/token", {"grant_type": "client_credentials"}
            )
        assert len(mock.calls) == 2


async def test_oversized_bodies_are_cut(http: SafeHttp) -> None:
    with respx.mock() as mock:
        mock.get("https://tidal.com/huge").respond(200, content=b"x" * (safe_http.MAX_BYTES + 1))
        with pytest.raises(BlockedRequest, match="too large"):
            await http.get("https://tidal.com/huge")


async def test_short_links_reveal_their_target_without_fetching_it(http: SafeHttp) -> None:
    with respx.mock(assert_all_called=False) as mock:
        mock.get("https://spotify.link/abc").respond(
            307, headers={"location": "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"}
        )
        target = mock.get("https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT").respond(200)
        url = await http.follow_short_link("https://spotify.link/abc")
        assert url == "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT"
        assert not target.called


async def test_throttle_spaces_out_requests_per_host(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(safe_http, "MIN_INTERVAL_SECONDS", {"itunes.apple.com": 3.0})
    waits: list[float] = []

    async def fake_sleep(seconds: float) -> None:
        waits.append(seconds)

    monkeypatch.setattr(safe_http.asyncio, "sleep", fake_sleep)
    throttle = Throttle()
    for _ in range(2):
        async with throttle.slot("itunes.apple.com"):
            pass
    async with throttle.slot("api.deezer.com"):
        pass
    assert len(waits) == 1
    assert 2.9 < waits[0] <= 3.0
