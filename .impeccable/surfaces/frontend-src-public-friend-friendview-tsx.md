---
version: 1
slug: "frontend-src-public-friend-friendview-tsx"
primary_target: "frontend/src/public/friend/FriendView.tsx"
related_targets: ["frontend/src/public/friend/Lineup.tsx","frontend/src/public/friend/RevealOverlay.tsx"]
---

## Scope

The friend calendar at /c/:slug and its parts: first-visit intro with the platform choice, the lineup poster, the announcement reveal, the song card, My Drops, reminders and reporting. The creator preview (/studio/:id/preview) renders the same surface.

## Mode

Experience: the friend is inside the work. The poster leads from the first viewport.

## Audience and job

Friends who got a share link in a message, on phones, once a day for up to 31 days. Job: see what is out, open today's drop, catch up on missed days, leave for their own platform in one tap.

## Direction

Lineup: the calendar is a festival lineup poster, one act announced each midnight, the last day is the headliner. Opened days show the artist in heavy condensed white capitals; locked days are outlined TBA; days that are out but unopened are outlined with an underline; today is lit by the stage-light streak.

## Memorable moment

Opening a day is an announcement: stage light, the cover assembling block by block, the artist name scrambling into place, then the song card with the friend's platform as the white pill.

## Constraints

Tile buttons keep the accessible names "Day N, locked / ready to open / waiting for you / opened / coming soon". The next unlock is always visible (status line and the next slot). Reduced motion skips the announcement and the light.

## Open decisions

None.
