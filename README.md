# Advent Drops

Invite-only musical advent calendars. Someone with an invite code builds a calendar of songs and
shares one link. Friends open one tile per day, at midnight in their own timezone, and listen on
the platform they prefer.

Status: under construction.

## Stack

- Server: Python 3.13, FastAPI, SQLAlchemy, SQLite
- Pages: React + TypeScript (Vite), compiled to static files served by the Python server
- Delivery: a single Docker image

## License

MIT, see LICENSE.
