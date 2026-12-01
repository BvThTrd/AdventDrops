"""Live coverage run against the real platforms (network required, never run in CI).

Usage: uv run python -m tests.live_resolver_coverage [country]
"""

import asyncio
import sys
from collections import Counter

import httpx

from app.resolver.safe_http import SafeHttp, Throttle
from app.resolver.service import ResolveError, Resolver
from app.resolver.sources import deezer
from app.resolver.sources.ytmusic import YouTubeMusic
from app.resolver.types import PLATFORMS

QUERIES = (
    ("One More Time", "Daft Punk"),
    ("Alors on danse", "Stromae"),
    ("My Heart Will Go On", "Celine Dion"),
    ("All I Want for Christmas Is You", "Mariah Carey"),
    ("Last Christmas", "Wham!"),
    ("It's Beginning to Look a Lot Like Christmas", "Michael Buble"),
    ("Blinding Lights", "The Weeknd"),
    ("Levitating", "Dua Lipa"),
    ("Bohemian Rhapsody", "Queen"),
    ("Viva La Vida", "Coldplay"),
    ("bad guy", "Billie Eilish"),
    ("Shape of You", "Ed Sheeran"),
    ("Rolling in the Deep", "Adele"),
    ("HUMBLE.", "Kendrick Lamar"),
    ("Balance ton quoi", "Angele"),
    ("Les etoiles filantes", "Les Cowboys Fringants"),
    ("Mistletoe", "Justin Bieber"),
    ("Rockin' Around the Christmas Tree", "Brenda Lee"),
    ("Jingle Bell Rock", "Bobby Helms"),
    ("Wake Me Up", "Avicii"),
    ("Summer", "Calvin Harris"),
    ("Get Lucky", "Daft Punk"),
    ("J'ai demande a la lune", "Indochine"),
    ("Anti-Hero", "Taylor Swift"),
    ("Strobe", "deadmau5"),
)
EXTRA_SOURCES = (
    "https://open.spotify.com/track/4cOdK2wGLETKBW3PvgPWqT",
    "https://www.youtube.com/watch?v=dQw4w9WgXcQ",
    "https://soundcloud.com/forss/flickermood",
    "https://tidal.com/browse/track/1550549",
)


async def main(country: str) -> None:
    async with httpx.AsyncClient() as client:
        throttle = Throttle()
        http = SafeHttp(client, throttle)
        resolver = Resolver(http, YouTubeMusic(throttle), itunes_country=country)
        urls = []
        for title, artist in QUERIES:
            found = await deezer.search(http, title, artist)
            if found:
                urls.append(found[0].url)
            else:
                print(f"no Deezer seed for {artist} - {title}")
        urls.extend(EXTRA_SOURCES)

        tally: dict[str, Counter[str]] = {platform: Counter() for platform in PLATFORMS}
        for url in urls:
            try:
                resolved = await resolver.resolve_url(url)
            except ResolveError as exc:
                print(f"FAILED {url}: {exc.code}")
                continue
            for platform, link in resolved.links.items():
                tally[platform][link.badge] += 1
            found = {
                platform: link.url.rsplit("/", 1)[-1][:28]
                for platform, link in resolved.links.items()
                if link.badge != "search" and link.method != "source"
            }
            print(f"{resolved.artist[:22]:22} | {resolved.title[:34]:34} | {found}")

        print(f"\n{len(urls)} songs")
        for platform, counts in tally.items():
            total = sum(counts.values())
            exact = counts["exact"]
            print(
                f"{platform:14} exact {exact:3}/{total} ({exact / total:4.0%})"
                f"  matched {counts['matched']:3}  search {counts['search']:3}"
            )


if __name__ == "__main__":
    asyncio.run(main(sys.argv[1] if len(sys.argv) > 1 else "ca"))
