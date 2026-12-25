# Advent Drops

Invite-only musical advent calendars. You build a calendar of songs and share one link. Your
friends open one tile a day, at midnight where they live, and listen on the platform they prefer.

![A calendar as a friend sees it: the title and who it is from, an "Open day 4" button, day 24 as "The big drop", then the other days as a festival lineup of artist names, catch-up days and TBA](screenshots/calendar.png)

- One song a day, from December 1 to 24 or any dates you pick (1 to 31 days)
- Paste a link from any big platform: the site finds the same song everywhere else, with no API key
- Tiles stay sealed until midnight: the server never sends a locked song to the browser
- Invite only: nobody creates a calendar without a code you handed out
- Self-hosted: one Python process, one SQLite file, no third-party account needed
- English and French, picked from the browser language

## How it works

**Creators** open an invite link (or type the code on the home page) and create a calendar. They
paste song links, one per line, and every link becomes a card with its cover, title, artist and
the song on every platform. A song already in the calendar is never added twice: pasting it again,
even from another platform, says it is already in. They order the days by drag and drop, shuffle (pinned songs keep their
day), add a personal note per song, and preview any date with a slider to see exactly what friends
will see. Drafts save as you go: a calendar can be published with empty days (friends see them as
TBD) and finished later. An invite belongs to one person, so every device signed in with the same
code (the QR code in My calendars moves it to a phone) sees the same calendars, drafts included.
A browser holds one invite at a time: opening another invite's link first asks whether to switch,
naming both invites.
A Duplicate button in My calendars copies a calendar into a new draft with the same songs, days,
notes and settings, named "Title (1)", then "(2)" and so on; the copy takes one use of the invite.
Publishing gives a share link (with a QR code) for friends and a private edit link that also
works without the invite. Once a calendar is published, a Stats button (in the studio and in My
calendars) opens its stats page: how many times each day was opened, the overall score, how the
votes split, an average per day and a song-by-song table (by day, most opened or top rated):
counts and averages only, never who opened or rated what. After the last day it opens with a final
tally: the three best rated songs (at least two ratings) and the most opened day.

**Friends** open the share link, choose where they listen (Spotify, Apple Music, YouTube Music,
YouTube, Deezer, SoundCloud, TIDAL or Amazon Music) and get the grid:

- the calendar reads like a festival lineup: opened days show the artist, locked days say TBA,
  the last day is the headliner, and the next drop counts down; the eight days before the
  headliner are billed larger, and a calendar in order climbs from day 1 at the bottom up to it
- tapping a locked day only says "No peeking!"; today's day is lit and has its own "Open" button;
  missed days can be opened any time
- opening a day plays a short announcement (the cover assembles, the artist name decodes), then a
  song card with a big "Open in <your platform>" button, the other platforms, an optional inline
  player and the creator's note
- each song card asks for a rating from 1 to 5, drawn as animated line faces: a shivering face
  ("not my thing"), a bored one, a smile, a laugh that nods to the beat, and a flame for 5; the
  rating is saved and can be changed at any time
- opened songs are collected in "My Drops" with the rating given, and "Remind me" adds one daily
  reminder to their calendar app
- a calendar can be added to the phone's home screen from the browser menu: it opens straight on that
  calendar, full screen, under its own title
- once every day is out, the page opens with a short "That's a wrap": what they opened and rated, a
  button that opens the songs as a queue on YouTube (they can save it as a playlist) and one that
  copies the list as "Artist - Title" lines for a playlist importer. The full list is one tap away
- a friend who also has an invite finds every calendar sent to them under "Received" in My
  calendars, next to the ones they made ("Created"), with who sent it and its dates. The list
  belongs to the invite: a calendar opened on the phone is also on the laptop signed in with the
  same invite

**The admin** hands out invite codes. Each code has a number of uses (one use creates one
calendar) and an optional expiry. The admin console lists them, shows each code with its QR code
and revokes it. Its Dashboard tab, where the console opens, shows the site's numbers (calendars
online, drafts and disabled, songs, opens, ratings, open reports, invites nearly used up). Its
Calendars tab lists every calendar (sender, invite, songs, open reports) and
disables one so friends no longer find it and its edit links stop working; enabling it again puts
it back as it was. Nothing is deleted. A calendar with open friend reports shows them (reason and
text, never who sent one) and each can be marked as handled.

## Song links without API keys

| Pasted from | How the song is identified |
|---|---|
| Deezer | public API, including the ISRC |
| Apple Music | iTunes lookup API |
| Spotify | data from the public embed page |
| YouTube, YouTube Music | YouTube Music web API (ytmusicapi), oEmbed as fallback |
| SoundCloud | oEmbed |
| TIDAL | public page tags |

The song is then searched on Deezer, Apple Music, YouTube Music and YouTube, and matched by ISRC or
by cleaned title, artist and duration: within 3 seconds, or 20 seconds when the pasted link is a
music video, whose intro and outro run longer.

Spotify's own search needs an API key, so its link comes from ListenBrainz's public Spotify
mapping (free, no key, run by the non-profit MetaBrainz). It names candidate tracks for the
artist, title and album, and each is checked against Spotify's public embed page (title, artist,
duration) before one is kept. The album and the length come from an exact Deezer or Apple Music
match when there is one, from the pasted link otherwise.

A song too new or too niche for that mapping is looked for on its artist's Spotify page instead.
MusicBrainz (also run by MetaBrainz, no key) leads to that page from the artist's Deezer page,
or else from the artist's exact name. The page's public player lists the artist's ten most
played tracks, where a new single usually shows up, and each is checked the same way, so a
namesake finds nothing. A song missing from the main artist's ten is looked for among the
featured artists' ten (Deezer lists who is featured), up to two of them. This needs an exact
Deezer or Apple Music match, whose artist name is clean. Such a lookup can take 10 to 15
seconds: MusicBrainz answers one request a second.

Below the match threshold a platform gets a search link instead: a friend may land on a search
page, never on the wrong song. SoundCloud, TIDAL and Amazon Music get an exact link when the song
was pasted from them, a search link otherwise. Creators see a badge on every link (exact, matched
or search) and can replace any of them by pasting the right one.

A pasted link is then checked against the song as the lookup found it (never against a title a
creator edited): when the title and artist match and the length is within 2 seconds, it is
remembered for every calendar. The next lookup of that song, from any platform, gets it instead
of a search link; calendars already holding the song (same ISRC) get it at once, and `relink`
uses it too. A link that does not check out stays on its own calendar. The memory holds songs
and links only, never who pasted them.

With the optional Spotify key (it needs Spotify Premium, see
[Spotify key](#spotify-key-optional-needs-premium)), Spotify's own search comes first: by ISRC,
which names the very recording, then by artist and title, each result checked the same way. The
keyless steps stay the fallback.

ytmusicapi, the ListenBrainz labs endpoint, Spotify's public pages and the optional song.link page
reader are unofficial or experimental and can break without notice. MusicBrainz is sometimes too
busy to answer: it is asked three times, then the song keeps its Spotify search link. When one
fails, only that platform falls back to a search link; calendars keep working. Songs added before the resolver improved keep their search
links until `relink` looks them up again (see the everyday commands).

## Security and privacy

- Invite codes carry 80 random bits plus a check letter that catches typos in the browser
- Guessing is slowed per IP, per network (/24 and /64) and site-wide: escalating lockouts (15 min,
  1 h, 6 h, 24 h) and a proof-of-work challenge that gets harder after each failure
- The admin console lives at `/admin/`. Its address is no secret: only the admin password plus a
  code from an authenticator app opens it. Each code works once, and failed sign-ins count toward
  the same lockouts as invite codes.
- Every secret is an environment variable; the repository never contains one
- No accounts and no email. The only personal data is IP addresses in security logs, deleted
  after 30 days. Friends' progress stays in their own browser.
- A creator's invite code is kept in their browser (local storage) so it signs them back in;
  "Forget this browser" erases it. Revoking a code stops it opening anything.
- Rating a song sets one random cookie so the friend can change the score later. The database keeps
  the score with a keyed hash of that cookie, different for every calendar, and no IP address. New
  raters per IP address and rating writes per minute are capped.
- Opening a day for the first time in a browser adds one to that day's open count. The friend's
  page sends only day numbers: no cookie is set, no IP address or anything else about the friend
  is stored, the creator's own visits are left out, and reports per IP address are capped.

To report a vulnerability, see [SECURITY.md](SECURITY.md).

## Quick install with Docker

You need Docker with Compose (Docker Desktop on Windows and macOS) and git. No Python or Node on
your machine: everything is built inside the image.

```
git clone https://github.com/BvThTrd/AdventDrops.git
cd AdventDrops
docker compose build
docker compose run --rm setup
docker compose up -d
docker compose exec app python -m app.cli invite create --label "Family" --uses 3
```

`setup` asks for four things: the port on your computer (8000 if you just press Enter), the public
address of the site, your Apple Music country and an admin password. Then it shows a QR code for
your authenticator app and checks one code from it.
It generates everything else (the master key, the password hash, the TOTP secret) and writes it
all to `.env` next to `docker-compose.yml`, readable by you only. Keep that file private and back
it up: every invite code depends on it. Running `setup` again never overwrites it.

The last command prints your first invite link. Open it and create a calendar. For the next
invites, open the admin console at `<your address>/admin/` and sign in with your password, then a
code from your authenticator app.

The site listens on `127.0.0.1` only, at the port you chose, so nothing is exposed until you
decide:

- To try it on your computer, keep the default address `setup` offers (`http://127.0.0.1:<port>`)
  and open the invite link in Chrome, Edge or Firefox.
- On a server, give `setup` your real address (`https://drops.example.com`) and point your HTTPS
  reverse proxy at `127.0.0.1:<port>`. With Caddy and the default port, for example:

  ```
  drops.example.com {
      reverse_proxy 127.0.0.1:8000
  }
  ```

Everyday commands:

| Task | Command |
|---|---|
| Update to the latest code | `git pull`, then `docker compose up -d --build` |
| Follow the logs | `docker compose logs -f app` |
| Find links for songs still on search links | `docker compose exec app python -m app.cli relink --dry-run` to list, then without `--dry-run` to save. Links pasted by hand are kept |
| Create, list or revoke invites | the admin console at `/admin/`, or `docker compose exec app python -m app.cli invite create --label "Work" --uses 5`, `... invite list`, `... invite revoke <id>` |
| Put a calendar on another invite | `docker compose exec app python -m app.cli calendar list` and `... invite list` for the ids, then `... calendar move <calendar id> --invite <invite id>`. The old invite gets its calendar back, the new one counts it |
| Check that song lookups still work | `docker compose exec app python -m app.cli resolver-health` exits with an error and names the platform when one finds none of three test songs. The `resolver-health` workflow on GitHub runs it every morning and fails (GitHub emails you) when a platform stops matching |
| Copy the daily backups out | `docker compose cp backup:/backups ./backups` |
| Change the port later | edit `PORT` in `.env` (and `PUBLIC_BASE_URL` too if you browse `http://127.0.0.1` directly), then `docker compose up -d` |
| Stop everything | `docker compose down` (your data stays in the `data` volume) |

A `backup` service copies the database every day and keeps the last 14 copies in the `backups`
volume. Each copy is opened and checked right after it is written; a copy that cannot be read
back makes the service fail loudly (Docker restarts it) and never replaces an older good one.
`docker compose ps` shows the service as healthy while its newest copy is under 26 hours old, and
as unhealthy when backups stop.

With Portainer, create the stack from this Git repository (so Portainer can build the image) and
paste the lines of your `.env` as the stack's environment variables.

If something goes wrong:

| Symptom | Fix |
|---|---|
| `Bind for ...:8000 failed: port is already allocated` | Another program uses that port. Set another `PORT` in `.env`, then `docker compose up -d`. |
| `dependency failed to start: container advent-drops-app-1 is unhealthy` | The app did not start. `docker compose logs app` shows why. |
| Joining says "Your browser refused the sign-in cookie", or creating a calendar says "Your session ended" | The site is opened over plain `http://` at an address other than `127.0.0.1`, and browsers drop the `Secure` sign-in cookie there. Serve it over HTTPS (reverse proxy), or set `PUBLIC_BASE_URL=http://127.0.0.1:<port>` in `.env` and reach the server through an SSH tunnel: `ssh -L <port>:127.0.0.1:<port> you@server`. |
| The app keeps restarting and its logs say `exec /app/.venv/bin/python: operation not permitted` | Your Docker host refuses the `no-new-privileges` option (common with Docker inside a Proxmox LXC container). Add `NO_NEW_PRIVILEGES=false` to `.env`, then `docker compose up -d`. The image contains no setuid program, so the app loses no protection. |

## Install from source (for development)

You need [uv](https://docs.astral.sh/uv/) (it installs Python 3.13 by itself), Node.js 22 or newer,
and git. The commands are the same in PowerShell, macOS and Linux terminals.

**1. Get the code and build the pages**

```
git clone https://github.com/BvThTrd/AdventDrops.git
cd AdventDrops/frontend
npm ci
npm run build
cd ../backend
uv sync
```

**2. Generate your secrets** (in an interactive terminal: these commands refuse to print a secret
into a pipe or a log)

```
uv run python -m app.cli new-secrets
uv run python -m app.cli hash-password
uv run python -m app.cli totp-setup
```

`new-secrets` prints `APP_SECRET`. `hash-password` asks for your admin password and prints
`ADMIN_PASSWORD_HASH`. `totp-setup` shows a QR code to scan with your authenticator app and prints
`ADMIN_TOTP_SECRET` (if the QR code does not render, add `--svg totp.svg` and delete the file after
scanning).

**3. Create `backend/.env`** with those values (git ignores this file):

```
APP_ENV=development
PUBLIC_BASE_URL=http://127.0.0.1:8000
APP_SECRET=<from new-secrets>
ADMIN_PASSWORD_HASH=<from hash-password>
ADMIN_TOTP_SECRET=<from totp-setup>
STATIC_DIR=../frontend/dist
```

**4. Create the database and your first invite**

```
uv run python -m app.cli migrate
uv run python -m app.cli invite create --label "Family" --uses 3
```

The second command prints the code and the invite link, for example
`http://127.0.0.1:8000/join#NOEL-7K3Q-9TFD-M2RW-4HJP-A`.

**5. Start the server**

```
uv run uvicorn app.main:create_app --factory --host 127.0.0.1 --port 8000
```

Open the invite link, create your first calendar, paste a few songs and publish it. The admin
console is at `http://127.0.0.1:8000/admin/`.

Good to know:

- Browse with exactly the address in `PUBLIC_BASE_URL`: the server refuses form posts coming from
  any other origin (`localhost` and `127.0.0.1` count as different).
- Session cookies are `Secure`. Locally, Chrome, Edge and Firefox accept them on `127.0.0.1`; in
  production the site must be served over HTTPS.
- On Windows, run step 2 in PowerShell or Windows Terminal: Git Bash is not seen as an interactive
  terminal.
- The server needs outbound internet access to reach the music platforms.

## Managing invites

```
uv run python -m app.cli invite create --label "Family" --uses 5 --prefix NOEL --expires 2026-12-31
uv run python -m app.cli invite list
uv run python -m app.cli invite revoke 3
uv run python -m app.cli calendar list
uv run python -m app.cli calendar move 7 --invite 1
```

`calendar move` puts a calendar made with the wrong invite back on the right one.

Or from the browser: the admin console at `https://<your-site>/admin/` lists every invite with its
uses left and calendars, creates one (its link and QR code show at once), shows a code again and
revokes it. Sign in with your admin password, then a code from your authenticator app: each code
works once, a session lasts 12 hours, and "Sign out" ends it at once.

Codes look like `NOEL-7K3Q-9TFD-M2RW-4HJP-A`: a readable prefix you choose, 16 random characters
and a check letter. Share the invite link (`https://<your-site>/join#<code>`) rather than the bare
code. The code sits after the `#`, which browsers never send to servers, so it stays out of logs
and link previews. Treat a link like a house key: anyone holding it can create calendars until its
uses run out.

## Spotify key (optional, needs Premium)

Most sites can skip it. Without it, Spotify links come from ListenBrainz, then from the artist's
public Spotify page, which together find most songs, new releases included. A song they miss (an
artist MusicBrainz does not know yet, a deep cut outside the artist's ten most played tracks)
keeps a Spotify search link, and its creator can paste the right link by hand.

With a key, the server asks Spotify's own search first, by ISRC. Since March 9, 2026, Spotify
only lets a developer app work while its owner has Spotify Premium, so the key is worth it only
if you already pay for Premium. If the subscription lapses, the keyless steps take over.

1. Sign in at https://developer.spotify.com/dashboard with your Premium account and accept the
   developer terms.
2. Create an app: any name and description, `http://127.0.0.1:8000/callback` as redirect URI
   (the form wants one; it is never used), tick "Web API", save.
3. In the app's settings, copy the Client ID, then "View client secret" and copy it too.
4. Add both to `.env`, then restart and fill in the songs already added:

   ```
   SPOTIFY_CLIENT_ID=<client id>
   SPOTIFY_CLIENT_SECRET=<client secret>
   ```

   ```
   docker compose up -d
   docker compose exec app python -m app.cli relink
   ```

The secret only travels to `accounts.spotify.com`, never down a redirect, and stays in `.env`.
`docker compose exec app python -m app.cli resolver-health` shows how many test songs found
Spotify, so a wrong key shows up there.

When Spotify refuses the key (a wrong secret, or an app it blocks because its owner has no
Premium), the log says `spotify key refused status=...` once, and Spotify's own search is
skipped for an hour; the keyless steps keep finding links meanwhile. Without Premium, remove
both lines from `.env` and run `docker compose up -d`.

## Configuration

Every setting is an environment variable (or a line in `backend/.env`).

| Variable | Required | Default | Purpose |
|---|---|---|---|
| `PUBLIC_BASE_URL` | yes | | Address of the site, `https://...` in production |
| `APP_SECRET` | yes | | Master secret (32+ characters). Invite codes depend on it: never change it lightly |
| `ADMIN_PASSWORD_HASH` | yes | | Output of `hash-password` |
| `ADMIN_TOTP_SECRET` | yes | | Output of `totp-setup` |
| `APP_ENV` | no | `production` | `production` turns on HSTS |
| `TRUSTED_PROXY_IPS` | no | none | IPs or CIDR ranges of your reverse proxy, the only ones allowed to set `X-Forwarded-For` |
| `DATABASE_PATH` | no | `backend/data/advent.db` | SQLite database file |
| `STATIC_DIR` | no | `backend/static` | Folder holding the built pages (`frontend/dist`) |
| `LOOKUP_DAILY_QUOTA` | no | `150` | New songs one creator can look up per day |
| `ITUNES_COUNTRY` | no | `us` | Apple Music store used for links, for example `ca` or `fr` |
| `SONGLINK_PAGE_ENABLED` | no | `false` | Also read song.link pages (unofficial) to fill TIDAL and Amazon Music links |
| `SPOTIFY_CLIENT_ID` | no | none | Client ID of a Spotify developer app (its owner needs Premium), so Spotify's own search comes first (set both or neither) |
| `SPOTIFY_CLIENT_SECRET` | no | none | That app's client secret |
| `LOG_LEVEL` | no | `INFO` | `DEBUG`, `INFO`, `WARNING` or `ERROR` |

An `ADMIN_PATH` line left in an older `.env` is ignored: the console is always at `/admin/`, and the
line can go.

## Running it for real

The container runs `python -m app.cli serve`: it applies the database migrations, then serves on
port 8000. It runs as an unprivileged user on a read-only file system; only the `data` volume is
writable.

Before going live:

- serve the site over HTTPS only
- the rate limits need each visitor's real IP. `TRUSTED_PROXY_IPS` lists the only addresses
  allowed to pass it on in `X-Forwarded-For`. In Docker it defaults to the compose network gateway
  (`172.31.250.1`), which is right for a reverse proxy running on the same host. If your proxy runs
  in another container, set its address instead; behind Cloudflare, add Cloudflare's ranges.
- never publish port 8000 on a public interface while that gateway is trusted
- if `172.31.250.0/24` clashes with a network you already use, change the subnet in
  `docker-compose.yml` and `TRUSTED_PROXY_IPS` together
- choose a long admin password: the console address is public, so the password and the
  authenticator code are its only locks
- store the admin password and the TOTP secret in your password manager

## Development

```
cd backend
uv run ruff check .
uv run pyright
uv run pytest

cd ../frontend
npm run lint
npm run typecheck
npm test
npm run build
npx playwright install chromium
npx playwright test
```

The logo lives in `frontend/public/logo.svg` (the wave bow) and `frontend/public/favicon.svg` (the
bow icon). After changing either, `npm run brand:assets` (in `frontend/`) re-renders the 32px tab
icon, the Apple touch icon and the link preview `og.png`.

The Playwright tests start their own server with throwaway secrets and run every flow on desktop
and phone sizes. To use your installed Chrome instead of downloading Chromium, set the environment
variable `PW_CHANNEL=chrome`.

Install the git hooks once with `uv tool install pre-commit`, then `pre-commit install`: they run
gitleaks, ruff, eslint and an ASCII-only check on every commit.

Branches: work happens on `feature/*` and `fix/*` branches, merged into `develop` through pull
requests. `main` is production and only accepts pull requests from `develop` or `hotfix/*`.

```
backend/    FastAPI server, CLI, Alembic migrations, tests
frontend/   React pages (public bundle and a separate admin bundle), Playwright tests
.github/    CI, CodeQL, Dependabot
```

## Project status

- Done: invite codes and brute-force protection, creator sessions and edit links, song links
  without API keys, the creator studio, the friends' calendar with its reveal animation, My Drops,
  song ratings, the creator's stats page (opens and ratings), reminders and reports, Docker install with a setup
  wizard and daily backups
- Next: admin panel, prebuilt images published on each release
- Later: "Big Drop" finale for the last tile, sound effects, installable app, optional YouTube
  key, playlist import

## License

MIT, see [LICENSE](LICENSE).
