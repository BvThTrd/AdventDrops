import asyncio
import re
from typing import Any

import pytest
from fastapi import FastAPI
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Keys
from app.models import Calendar
from app.resolver.service import ResolveError
from app.routes import creator
from tests.helpers import client_from, create_invite, join, pow_solution

CALENDAR = {"title": "Noel 2026", "from_name": "John", "start_date": "2026-12-01"}


def payload(number: int) -> dict[str, Any]:
    return {
        "source_platform": "deezer",
        "source_url": f"https://www.deezer.com/track/{number}",
        "title": f"Song {number}",
        "artist": "Artist",
        "duration_ms": 200_000,
        "artwork_url": None,
        "isrc": None,
        "links": {
            "deezer": {
                "url": f"https://www.deezer.com/track/{number}",
                "badge": "exact",
                "method": "source",
                "id": str(number),
            },
            "spotify": {
                "url": "https://open.spotify.com/search/x",
                "badge": "search",
                "method": "search",
            },
        },
    }


@pytest.fixture(autouse=True)
def fake_resolver(monkeypatch: pytest.MonkeyPatch) -> None:
    async def resolve(db: Any, resolver: Any, url: str, session_id: int, quota: int) -> Any:
        if "amazon" in url:
            raise ResolveError("amazon_source")
        await asyncio.sleep(0)
        return payload(int(re.findall(r"\d+", url)[-1]))

    monkeypatch.setattr(creator, "resolve_for_creator", resolve)


@pytest.fixture(autouse=True)
def remembered(monkeypatch: pytest.MonkeyPatch) -> list[tuple[str, str]]:
    """Pasted links handed over to be checked and remembered: (platform, id), no network."""
    calls: list[tuple[str, str]] = []

    async def remember(db: Any, resolver: Any, track: Any, platform: str, ref: Any) -> bool:
        calls.append((platform, ref.id))
        return True

    monkeypatch.setattr(creator, "remember", remember)
    return calls


async def creator_client(
    app: FastAPI, db: AsyncSession, keys: Keys, ip: str, uses: int = 3
) -> AsyncClient:
    http = client_from(app, ip)
    _, code = await create_invite(db, keys, uses=uses)
    assert (await join(http, code)).status_code == 200
    return http


async def new_calendar(http: AsyncClient, **overrides: Any) -> dict[str, Any]:
    response = await http.post("/api/calendars", json={**CALENDAR, **overrides})
    assert response.status_code == 201, response.text
    return response.json()


async def add(http: AsyncClient, calendar_id: int, number: int) -> dict[str, Any]:
    response = await http.post(
        f"/api/calendars/{calendar_id}/tracks",
        json={"url": f"https://www.deezer.com/track/{number}"},
    )
    assert response.status_code == 201, response.text
    return response.json()


async def test_creating_a_calendar_uses_one_invite_use(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.1", uses=2)
    created = await new_calendar(http, message="Line one\r\nLine two")
    assert created["status"] == "draft"
    assert created["message"] == "Line one\nLine two"
    assert re.fullmatch(r"[A-Za-z0-9]{12}", created["slug"])
    assert created["share_url"] == f"https://testserver/c/{created['slug']}"
    assert (await http.get("/api/session")).json()["uses_left"] == 1
    mine = (await http.get("/api/my/calendars")).json()
    assert [item["id"] for item in mine] == [created["id"]]


@pytest.mark.parametrize(
    "overrides",
    [
        {"unlock_mode": "fixed", "fixed_tz": "Mars/Olympus"},
        {"title": "Bad\x00title"},
        {"title": "   "},
        {"day_count": 40},
        {"start_date": "1999-12-01"},
        {"extra": "field"},
    ],
)
async def test_invalid_calendars_are_refused(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys, overrides: dict[str, Any]
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.2")
    response = await http.post("/api/calendars", json={**CALENDAR, **overrides})
    assert response.status_code == 422


async def test_two_creators_racing_for_the_last_use(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    _, code = await create_invite(db, keys, uses=1)
    first, second = client_from(app, "198.51.100.3"), client_from(app, "198.51.100.4")
    for http in (first, second):
        assert (await join(http, code)).status_code == 200
    results = await asyncio.gather(
        first.post("/api/calendars", json=CALENDAR), second.post("/api/calendars", json=CALENDAR)
    )
    assert sorted(response.status_code for response in results) == [201, 409]


async def test_edit_link_sessions_cannot_create(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    owner = await creator_client(app, db, keys, "198.51.100.5")
    calendar = await new_calendar(owner)
    published = (await owner.post(f"/api/calendars/{calendar['id']}/publish")).json()
    token = published["edit_url"].split("#", 1)[1]
    other = client_from(app, "198.51.100.6")
    solution = await pow_solution(other, purpose="edit")
    assert (
        await other.post("/api/edit/exchange", json={"token": token, "pow": solution})
    ).status_code == 200
    response = await other.post("/api/calendars", json=CALENDAR)
    assert response.json()["error"] == "no_invite"
    assert (await other.get(f"/api/calendars/{calendar['id']}")).status_code == 200


async def test_songs_fill_the_next_free_day_even_in_parallel(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.7")
    calendar = await new_calendar(http, day_count=3)
    results = await asyncio.gather(*(add(http, calendar["id"], number) for number in range(1, 6)))
    days = sorted((track["day"] for track in results), key=lambda day: day or 99)
    assert days == [1, 2, 3, None, None]
    amazon = await http.post(
        f"/api/calendars/{calendar['id']}/tracks", json={"url": "https://music.amazon.com/tracks/1"}
    )
    assert amazon.status_code == 400
    assert amazon.json()["error"] == "resolve_amazon_source"


async def test_a_song_lands_once_however_often_it_is_pasted(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    """A slow lookup invites a second paste, and the two adds of one song can even race."""
    http = await creator_client(app, db, keys, "198.51.100.8")
    calendar = await new_calendar(http, day_count=3)
    path = f"/api/calendars/{calendar['id']}/tracks"
    racing = await asyncio.gather(
        http.post(path, json={"url": "https://www.deezer.com/track/7"}),
        http.post(path, json={"url": "https://www.deezer.com/track/7?utm_source=share"}),
    )
    assert sorted(response.status_code for response in racing) == [201, 409]
    first = next(response.json() for response in racing if response.status_code == 201)
    again = await http.post(path, json={"url": "https://www.deezer.com/en/track/7"})
    assert again.status_code == 409
    assert again.json()["error"] == "already_added"
    assert again.json()["track"] == first
    tracks = (await http.get(f"/api/calendars/{calendar['id']}")).json()["tracks"]
    assert [track["id"] for track in tracks] == [first["id"]]


async def test_the_same_song_from_another_platform_is_already_there(
    app: FastAPI,
    client: AsyncClient,
    db: AsyncSession,
    keys: Keys,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Only a link the lookup is sure of makes two pastes one song: a likely match does not."""

    def from_spotify(item: str, deezer_badge: str) -> dict[str, Any]:
        url = f"https://open.spotify.com/track/{item}"
        return {
            **payload(7),
            "source_platform": "spotify",
            "source_url": url,
            "links": {
                "spotify": {"url": url, "badge": "exact", "method": "source", "id": item},
                "deezer": {
                    "url": "https://www.deezer.com/track/7",
                    "badge": deezer_badge,
                    "method": "name match",
                    "id": "7",
                },
            },
        }

    songs = {
        "https://www.deezer.com/track/7": payload(7),
        "https://open.spotify.com/track/sp7": from_spotify("sp7", "exact"),
        "https://open.spotify.com/track/live7": from_spotify("live7", "matched"),
    }

    async def resolve(db: Any, resolver: Any, url: str, session_id: int, quota: int) -> Any:
        return songs[url]

    monkeypatch.setattr(creator, "resolve_for_creator", resolve)
    http = await creator_client(app, db, keys, "198.51.100.9")
    calendar = await new_calendar(http)
    path = f"/api/calendars/{calendar['id']}/tracks"
    first = (await http.post(path, json={"url": "https://www.deezer.com/track/7"})).json()
    same = await http.post(path, json={"url": "https://open.spotify.com/track/sp7"})
    assert same.status_code == 409
    assert same.json()["track"]["id"] == first["id"]
    look_alike = await http.post(path, json={"url": "https://open.spotify.com/track/live7"})
    assert look_alike.status_code == 201
    tracks = (await http.get(f"/api/calendars/{calendar['id']}")).json()["tracks"]
    assert [track["id"] for track in tracks] == [first["id"], look_alike.json()["id"]]


async def test_editing_a_song_and_its_links(
    app: FastAPI,
    client: AsyncClient,
    db: AsyncSession,
    keys: Keys,
    remembered: list[tuple[str, str]],
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.8")
    calendar = await new_calendar(http)
    track = await add(http, calendar["id"], 1)
    url = f"/api/calendars/{calendar['id']}/tracks/{track['id']}"
    spotify = "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT?si=x"
    response = await http.patch(
        url, json={"note": "For you", "pinned": True, "links": {"spotify": spotify}}
    )
    assert response.status_code == 200
    body = response.json()
    assert (body["note"], body["pinned"]) == ("For you", True)
    assert body["links"]["spotify"] == {
        "url": "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
        "badge": "exact",
        "method": "manual",
    }
    for platform, bad in (
        ("spotify", "https://www.deezer.com/track/1"),
        ("amazon_music", "https://music.amazon.evil.example/tracks/1"),
        ("youtube", "javascript:alert(1)"),
    ):
        refused = await http.patch(url, json={"links": {platform: bad}})
        assert refused.status_code == 400, platform
    reset = await http.patch(url, json={"links": {"spotify": ""}})
    assert reset.json()["links"]["spotify"]["badge"] == "search"
    amazon = await http.patch(
        url, json={"links": {"amazon_music": "https://music.amazon.com/tracks/B0X"}}
    )
    assert amazon.json()["links"]["amazon_music"]["badge"] == "exact"
    # The pasted Spotify link went to be checked once; a cleared link and an Amazon Music link
    # (which cannot be read) did not.
    assert remembered == [("spotify", "4cOdK2wGLETKBW3PvgPWqT")]


async def test_a_short_share_link_pasted_with_its_sentence_is_followed_to_the_song(
    app: FastAPI,
    client: AsyncClient,
    db: AsyncSession,
    keys: Keys,
    remembered: list[tuple[str, str]],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    followed: list[str] = []

    async def follow_short_link(short: str) -> str:
        followed.append(short)
        return "https://soundcloud.com/john-tallboy/maneater-edit?utm_source=clipboard"

    monkeypatch.setattr(app.state.resolver.http, "follow_short_link", follow_short_link)
    http = await creator_client(app, db, keys, "198.51.100.18")
    calendar = await new_calendar(http)
    track = await add(http, calendar["id"], 1)
    url = f"/api/calendars/{calendar['id']}/tracks/{track['id']}"
    shared = "Listen to MANEATER (edit) by John on #SoundCloud\nhttps://on.soundcloud.com/5E5WdCmLKgAt5680Wy"
    response = await http.patch(url, json={"links": {"soundcloud": shared}})
    assert response.status_code == 200, response.text
    assert response.json()["links"]["soundcloud"] == {
        "url": "https://soundcloud.com/john-tallboy/maneater-edit",
        "badge": "exact",
        "method": "manual",
    }
    assert followed == ["https://on.soundcloud.com/5E5WdCmLKgAt5680Wy"]
    assert remembered == [("soundcloud", "john-tallboy/maneater-edit")]
    # A short link that opens a song on another platform is still refused.
    wrong = await http.patch(url, json={"links": {"spotify": "https://on.soundcloud.com/AbC"}})
    assert wrong.status_code == 400


async def test_reorder_shuffle_and_shrinking(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.9")
    calendar = await new_calendar(http, day_count=4)
    first, second, third = [await add(http, calendar["id"], n) for n in (1, 2, 3)]
    base = f"/api/calendars/{calendar['id']}"

    swapped = await http.put(
        f"{base}/order",
        json={
            "days": [
                {"track_id": first["id"], "day": 2},
                {"track_id": second["id"], "day": 1},
                {"track_id": third["id"], "day": None},
            ]
        },
    )
    assert swapped.status_code == 200
    days = {track["id"]: track["day"] for track in swapped.json()["tracks"]}
    assert days == {first["id"]: 2, second["id"]: 1, third["id"]: None}

    duplicate = await http.put(
        f"{base}/order",
        json={
            "days": [
                {"track_id": first["id"], "day": 1},
                {"track_id": second["id"], "day": 1},
                {"track_id": third["id"], "day": None},
            ]
        },
    )
    missing = await http.put(f"{base}/order", json={"days": [{"track_id": first["id"], "day": 1}]})
    assert duplicate.status_code == missing.status_code == 400

    await http.patch(f"{base}/tracks/{first['id']}", json={"pinned": True})
    for _ in range(5):
        shuffled = (await http.post(f"{base}/shuffle")).json()
        pinned = next(track for track in shuffled["tracks"] if track["id"] == first["id"])
        assert pinned["day"] == 2
        assert shuffled["placed_count"] == 3

    shrunk = (await http.patch(base, json={"day_count": 1})).json()
    assert shrunk["placed_count"] <= 1
    assert all(track["day"] in (1, None) for track in shrunk["tracks"])


async def test_publish_gives_the_edit_link_once(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.10")
    calendar = await new_calendar(http)
    first = (await http.post(f"/api/calendars/{calendar['id']}/publish")).json()
    again = (await http.post(f"/api/calendars/{calendar['id']}/publish")).json()
    assert first["edit_url"].startswith("https://testserver/edit#")
    assert again["edit_url"] is None
    assert first["calendar"]["status"] == "published"
    assert first["calendar"]["has_edit_link"] is True

    rotated = (await http.post(f"/api/calendars/{calendar['id']}/edit-link")).json()["edit_url"]
    assert rotated != first["edit_url"]
    assert (await http.get(f"/api/calendars/{calendar['id']}")).status_code == 200
    stranger = client_from(app, "198.51.100.11")
    old_token = first["edit_url"].split("#", 1)[1]
    solution = await pow_solution(stranger, purpose="edit")
    stale = await stranger.post("/api/edit/exchange", json={"token": old_token, "pow": solution})
    assert stale.status_code == 400


async def test_preview_follows_the_date_slider(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.12")
    calendar = await new_calendar(http, day_count=5)
    for number in range(1, 6):
        await add(http, calendar["id"], number)
    base = f"/api/calendars/{calendar['id']}/preview"
    before = (await http.get(base, params={"as_of": "2026-11-30", "tz": "America/Montreal"})).json()
    third = (await http.get(base, params={"as_of": "2026-12-03", "tz": "America/Montreal"})).json()
    assert [tile["state"] for tile in before["tiles"]] == ["locked"] * 5
    assert [tile["state"] for tile in third["tiles"]] == ["unlocked"] * 3 + ["locked"] * 2
    assert third["tiles"][2]["track"]["title"] == "Song 3"
    assert third["tiles"][2]["track"]["embeds"]["deezer"].endswith("/track/3")
    assert "track" not in third["tiles"][3]
    assert third["timezone"] == "America/Montreal"


async def test_other_people_cannot_touch_my_calendar(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    owner = await creator_client(app, db, keys, "198.51.100.13")
    calendar = await new_calendar(owner)
    track = await add(owner, calendar["id"], 1)
    intruder = await creator_client(app, db, keys, "198.51.100.14")
    base = f"/api/calendars/{calendar['id']}"
    attempts = [
        intruder.get(base),
        intruder.patch(base, json={"title": "Mine now"}),
        intruder.delete(base),
        intruder.post(f"{base}/publish"),
        intruder.post(f"{base}/edit-link"),
        intruder.patch(f"{base}/tracks/{track['id']}", json={"note": "x"}),
        intruder.get(f"{base}/qr.svg"),
    ]
    for response in await asyncio.gather(*attempts):
        assert response.status_code == 404
    assert (await client_from(app, "198.51.100.15").get(base)).status_code == 401


async def test_disabled_calendars_are_frozen(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.16")
    calendar = await new_calendar(http)
    stored = await db.get(Calendar, calendar["id"])
    assert stored is not None
    stored.status = "disabled"
    await db.commit()
    response = await http.patch(f"/api/calendars/{calendar['id']}", json={"title": "x"})
    assert response.status_code == 403


async def test_qr_code_and_delete(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.17")
    calendar = await new_calendar(http)
    qr = await http.get(f"/api/calendars/{calendar['id']}/qr.svg")
    assert qr.headers["content-type"] == "image/svg+xml"
    assert qr.text.startswith("<svg")
    assert (await http.delete(f"/api/calendars/{calendar['id']}")).status_code == 204
    assert (await http.get(f"/api/calendars/{calendar['id']}")).status_code == 404


async def test_duplicating_copies_the_calendar_and_its_songs_into_a_new_draft(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.40", uses=4)
    source = await new_calendar(
        http,
        title="Christmas songs",
        message="For Michelle",
        day_count=5,
        layout="ordered",
        unlock_mode="fixed",
        fixed_tz="Europe/Paris",
    )
    base = f"/api/calendars/{source['id']}"
    first, second = [await add(http, source["id"], number) for number in (1, 2)]
    await http.patch(f"{base}/tracks/{first['id']}", json={"pinned": True, "note": "Our song"})
    assert (await http.post(f"{base}/publish")).status_code == 200

    response = await http.post(f"{base}/duplicate")
    assert response.status_code == 201, response.text
    copy = response.json()
    assert copy["id"] != source["id"]
    assert copy["slug"] != source["slug"]
    assert copy["title"] == "Christmas songs (1)"
    assert copy["status"] == "draft"
    assert copy["published_at"] is None
    assert copy["has_edit_link"] is False
    settings = ("from_name", "message", "start_date", "day_count", "layout", "unlock_mode")
    for field in (*settings, "fixed_tz"):
        assert copy[field] == source[field], field
    assert copy["fixed_tz"] == "Europe/Paris"

    def songs(calendar: dict[str, Any]) -> list[tuple[Any, ...]]:
        return sorted(
            (track["day"], track["pinned"], track["title"], track["note"], track["source_url"])
            for track in calendar["tracks"]
        )

    stored = (await http.get(base)).json()
    assert songs(copy) == songs(stored)
    assert {track["id"] for track in copy["tracks"]}.isdisjoint({first["id"], second["id"]})
    assert (await http.get("/api/session")).json()["uses_left"] == 2

    again = (await http.post(f"{base}/duplicate")).json()
    of_copy = (await http.post(f"/api/calendars/{copy['id']}/duplicate")).json()
    assert again["title"] == "Christmas songs (2)"
    assert of_copy["title"] == "Christmas songs (3)"
    mine = (await http.get("/api/my/calendars")).json()
    assert [item["title"] for item in mine][:3] == [
        "Christmas songs (3)",
        "Christmas songs (2)",
        "Christmas songs (1)",
    ]

    # The source keeps its songs: editing the copy leaves it alone.
    copied_first = next(track for track in copy["tracks"] if track["title"] == first["title"])
    await http.patch(
        f"/api/calendars/{copy['id']}/tracks/{copied_first['id']}", json={"note": "Changed"}
    )
    assert songs((await http.get(base)).json()) == songs(stored)


async def test_duplicating_needs_a_use_left_and_a_calendar_of_mine(
    app: FastAPI, client: AsyncClient, db: AsyncSession, keys: Keys
) -> None:
    http = await creator_client(app, db, keys, "198.51.100.41", uses=1)
    source = await new_calendar(http)
    base = f"/api/calendars/{source['id']}"
    used_up = await http.post(f"{base}/duplicate")
    assert used_up.status_code == 409
    assert used_up.json()["error"] == "invite_used_up"
    assert len((await http.get("/api/my/calendars")).json()) == 1

    intruder = await creator_client(app, db, keys, "198.51.100.42")
    assert (await intruder.post(f"{base}/duplicate")).status_code == 404
    assert (await intruder.get("/api/session")).json()["uses_left"] == 3

    stored = await db.get(Calendar, source["id"])
    assert stored is not None
    stored.status = "disabled"
    await db.commit()
    # A calendar the admin disabled is not copied out from under the moderation.
    assert (await http.post(f"{base}/duplicate")).status_code == 403
