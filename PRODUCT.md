# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Friends (recipients).** They receive a share link in a message, almost always on a phone. They
  come back once a day for up to 31 days (usually December 1 to 24) to open that day's song, often
  late at night when the tile unlocks or in the morning. They pick the platform they listen on
  (Spotify, Apple Music, YouTube Music, YouTube, Deezer, SoundCloud, TIDAL, Amazon Music) and leave
  for that app. Many never had an account anywhere on the site and never will.
- **Creators.** People who received an invite code from the site admin. They build a calendar for a
  partner, a friend, a family or a group: paste song links, order the days, write a note per song,
  preview what friends will see, publish, then share one link. Desktop or phone, a few sessions per
  season, plus later edits through a private edit link.
- **The admin.** Runs the self-hosted instance and hands out invite codes, from the console at
  `/admin/` or the command line. One person, desktop first, a few visits per season.

Both friends and creators are first-class: the redesign gives the daily ritual and the building
craft the same level of care (confirmed by the user, 2026-12-01).

## Product Purpose

Musical advent calendars. One song a day, unlocked at midnight where the friend lives, with the
creator's personal note. Success: friends come back every day, the reveal feels like a small event,
and the song opens on their own platform in one tap. For creators: a calendar goes from pasted links
to a shareable link in minutes.

## Positioning

- Invite only and self-hosted: one Python process and one SQLite file, no third-party account.
- No API keys: a pasted link from any big platform is matched to the same song everywhere else.
- Locked means locked: the server never sends a locked song to the browser, so nobody can peek.
- One link, every platform: each friend listens where they already listen.

## Operating Context

- A December ritual (or any dates the creator picks, 1 to 31 days), opened from chat apps on phones.
- Unlock at local midnight per friend time zone, or at a fixed time zone chosen by the creator.
- English and French, picked from the browser language, switchable in the header.
- Friends can catch up on missed days; opened songs collect in "My Drops"; "Remind me" adds a daily
  reminder through an .ics file.
- Creators paste links one per line, drag songs between days (pointer and keyboard), shuffle with
  pinned songs kept in place, preview any date with a slider, publish, share with a QR code.

## Capabilities and Constraints

- Stack: React 19, React Router 8, Tailwind CSS 4, Motion 14, dnd-kit, i18next, Vite 8. Served by the
  FastAPI backend as static files.
- Strict Content-Security-Policy: no inline scripts, no inline style attributes in HTML, styles and
  fonts from the site itself only, images only from the site and the music platforms' cover hosts,
  iframes only from the platforms' embed players. No external fonts, scripts or trackers.
- The public bundle and the admin bundle must stay separate (a build check enforces it).
- Every file in the repository is ASCII only; translations store accents as JSON escapes.
- Browser tests find elements by role and accessible name (for example "Day 3, ready to open"),
  so those names are part of the contract.
- The admin console lives at the fixed path `/admin/`: only the password and a one-time
  authenticator code protect it, no hidden address (decided by the user, 2026-12-02). It reuses the
  poster design system in a plain working register: a sign-in, an invite list and a create panel.

## Brand Commitments

- Name: Advent Drops.
- Voice: short, warm, a little playful ("You're in!", "No peeking!", "Open me!"), never salesy.
- Visual references pinned by the user (2026-12-01), taken from https://ovo-snowie.webflow.io/features:
  pure black ground with large, tight white headlines; falling snow and chromatic light streaks;
  a hairline grid layout (1px dividers, generous air). Not taken: mockups composited over photos.
- Component library: Magic UI (https://magicui.design) is used only where a component carries the
  product's meaning (opening a day, counting down, revealing); decorative glow components are out.
- The user wants nothing that reads as generic AI-generated design.
- Christmas color, asked for by the user (2026-12-01): present but restrained and WCAG AA. Holly red
  marks today's action, gold the last day (the headliner), pine green the days still to catch up, and
  the stage light uses the same three hues. Everything else stays black and white.
- Gold also marks the creator's Publish button, asked for by the user (2026-12-02).
- Stage light, revised at the user's request (2026-12-02) because the first rays read as generic AI
  glow: a composed rig of crossed follow spots, never randomly scattered rays. The beams stay smooth:
  the dust and haze texture of the first rig read as stray pixels to the user and were removed.
- Platform choice, revised at the user's request (2026-12-02) because the square grid felt too boxy:
  rounded pills, the chosen one white, the selection gliding between them.
- Snow, revised at the user's request (2026-12-02) because round dots did not read as snowflakes:
  real six-armed crystals with branches in three depths, specks only far away.
- Logo, decided by the user (2026-12-02): "The Wave Bow", one holly line that beats like a pulse and
  ties a gift bow in the middle, redrawn as vector from the user's own generated reference. It
  replaced the gold star, then the Drop note, everywhere (favicon, header, Apple icon, link
  preview). The browser tab names the current view (Calendar, My Drops, the open day, Studio,
  Stats).
- An invite belongs to one person (user, 2026-12-02): every device signed in with the same code sees
  and edits the calendars made with it, drafts included, so a calendar can be started anywhere and
  finished later anywhere. The code is kept in the browser to sign its owner back in, a QR in My
  calendars moves it to a phone, "Forget this browser" (red, confirmed in a dialog) erases it, and
  revoking a code cuts the access it gave. A spent code still signs its owner in to manage.
- Days the creator has not filled read TBD ("A definir" in French), apart from TBA, which means a
  song is waiting behind the date.
- Billing and running order, asked for by the user (2026-12-05): the last day is the big drop, the
  four days before it are billed a size down, and the four before those a size further down; the
  rest share the base size. A calendar "In order" climbs: day 1 at the bottom, each tier on its own
  line, growing up to the big drop on top. A scrambled calendar keeps the same sizes wherever the
  shuffle puts each day.
- Song ratings, asked for by the user (2026-12-02): friends rate each song from 1 to 5 with animated
  SVG faces (never yellow emoji faces), 5 being a moving flame. Ratings are saved, anonymous, and
  only the creator sees them, as averages and counts per song and for the whole calendar.
- Stats page and open counts, asked for by the user (2026-12-04): a Stats button in the studio and
  in My calendars opens a page with opens and ratings, per day and per song. An open is a bare
  number per song: each browser reports a day once, with no cookie and no identity, and the
  creator's own visits are left out. "No tracking" still holds: nothing follows a person.
- A song goes into a calendar once (user report of duplicates, 2026-12-04): pasting it again, from
  the same link written another way or from a platform where the lookup is sure it is the same
  song, says "already in" and adds nothing. A slow lookup pasted a second time no longer doubles a
  song, and the studio list stays right whatever order the server's replies come back in.
- A browser holds one invite and never swaps it silently (user report, 2026-12-04: a calendar
  landed on a friend's invite after its link was opened in the creator's own browser). Opening
  another invite's link asks first and names both invites, so an invite's name is no longer
  private to the admin: its holder sees it at that moment. `calendar move` fixes a calendar
  already made with the wrong invite.
- A published calendar whose last day is behind it shows as "Wrapped" (asked for by the user,
  2026-12-25), in My calendars and in the console, and sorts after the ones still running. It is a
  label worked out from the dates, not a stored state: the calendar stays published and shareable.
- My calendars has two tabs, asked for by the user (2026-12-05): "Created" (the invite's
  calendars) and "Received" (calendars someone shared), so everything is in one place.
- Received belongs to the invite, not the browser (user, 2026-12-05: "a calendar I open with
  invite X must be there on another browser with invite X"). Opening a published calendar while
  signed in with an invite records that pair on the server (invite, calendar, last opened); every
  device of the invite lists it. Only that invite's holder sees the list: not the calendar's
  creator, not the admin console, and the privacy page says so. Friends without an invite leave
  nothing. The invite's own calendars are left out, "Remove" takes a calendar off the invite's
  list (its link brings it back), and an unpublished or disabled one is hidden until it is back.
  Opened days and ratings still stay per browser.
- Duplicate, asked for by the user (2026-12-05): a button next to Edit copies a calendar into a
  new draft (songs, days, pins, notes and settings), titled with the first free number, "Title
  (1)", "(2)"; a copy of a copy counts on from the first title. The copy is a new calendar, so it
  takes one use of the invite and a dialog says so before anything happens; the button is hidden
  when no use is left. Friends' ratings and opens stay with the original.

## Evidence on Hand

- Real song covers, titles and artists come from the music platforms at runtime.
- No testimonials, user counts, logos, press or pricing exist. None may be invented.

## Product Principles

1. The day is the unit: one tile, one song, one moment. Everything else supports that moment.
2. Never spoil: a locked day looks and behaves locked, and the reveal is earned.
3. Meet people where they listen: the platform the friend chose is always the first action.
4. Building is a craft: creators see exactly what friends will see before they share.
5. Private by default: no accounts, no tracking, links that can be rotated.

## Accessibility & Inclusion

- WCAG 2.2 AA contrast and focus visibility; every action works with a keyboard, including moving
  songs between days.
- prefers-reduced-motion turns off snow, streaks and the reveal sequence; content never depends on
  animation.
- Touch targets of at least 44px on phones; screen-reader labels on every tile state.
- English and French text must both fit; French runs about 20 percent longer.
- End of the calendar, proposed with the user's plan (2026-12-10): once every day is out, the friend
  page opens with "That's a wrap" above the tabs: how many songs they opened and rated, the whole
  lineup in order with their ratings. It is built in the browser from what the page already holds,
  so nothing new is stored or sent. The creator's Stats page gains "The final tally" once the last
  day has arrived: the best three songs (at least two ratings) and the most opened day, the same
  counts and averages as before, never who.
- Wrap-up revised, asked for by the user (2026-12-25): the recap took too much room and "Download
  the list" was of no use. The recap is now a short card (the list is closed until asked for), and
  the text download is replaced by two things. "Listen to it all on YouTube" opens
  `youtube.com/watch_videos?video_ids=...` with the songs that have a YouTube version (up to 50,
  at least two): no account, no key, and the friend can save the queue. It is an undocumented
  YouTube address, so it may stop working; checked in a headless browser on desktop and phone
  user agents the day it shipped. "Copy the list" copies "Artist - Title" lines for an importer
  such as TuneMyMusic or Soundiiz. A real playlist on Spotify or Deezer is not offered: it needs the
  friend to sign in to the platform and an app registered with it, and Spotify limits such apps to
  five users unless they are run by an organisation, while Deezer no longer opens its API to
  individuals. The final tally on the Stats page is also shortened, with the best rated songs
  closed until asked for.
- Wrap-up follows the friend's platform, asked for by the user (2026-12-26): the user wanted the
  listen-to-everything button to change with the platform. Only YouTube offers an address that opens
  several songs as a queue; the Spotify "trackset" address answers 404 on the web (tested), and
  Deezer, Apple Music, TIDAL and SoundCloud have none. So for a friend on YouTube or YouTube Music the
  queue leads; for any other platform "Copy the list" leads (its hint names their platform) and the
  YouTube queue stays as a second option, and the list of songs, once opened, links each song to the
  friend's own platform. Opening the whole calendar as one playlist on Spotify or Deezer still needs
  the friend's sign-in to that platform (see above).
- Home screen, proposed with the user's plan (2026-12-10): each published calendar serves its own web
  manifest (`/api/c/{slug}/manifest.webmanifest`, linked only from that calendar's page) so adding it
  to the home screen opens that calendar, not the landing page, which one shared manifest could not
  do. There is no service worker and no push: nothing new is stored about anyone. To check on a real
  iPhone: home screen apps there keep their own storage, so a friend may find days unopened and their
  platform choice lost, and an open could be counted again.

