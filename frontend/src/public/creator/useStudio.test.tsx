import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import type { CalendarDetail, CalendarSummary, Track } from '../../shared/types'
import { useStudio } from './useStudio'

type Reply = { status: number; body: unknown }

function song(id: number, day: number | null): Track {
  return {
    id,
    day,
    pinned: false,
    source_url: `https://www.deezer.com/track/${id}`,
    source_platform: 'deezer',
    title: `Song ${id}`,
    artist: 'Artist',
    artwork_url: null,
    duration_ms: null,
    note: '',
    links: {},
  }
}

function summaryWith(tracks: Track[], status: CalendarSummary['status'] = 'draft'): CalendarSummary {
  return {
    id: 1,
    slug: 'AbCdEfGh1234',
    status,
    created_at: '2026-11-30T10:00:00Z',
    published_at: status === 'published' ? '2026-12-01T10:00:00Z' : null,
    share_url: 'https://example.test/c/AbCdEfGh1234',
    has_edit_link: true,
    track_count: tracks.length,
    placed_count: tracks.filter((track) => track.day !== null).length,
    title: 'Noel',
    from_name: 'John',
    message: '',
    start_date: '2026-12-01',
    day_count: 24,
    layout: 'ordered',
    unlock_mode: 'local',
    fixed_tz: null,
  }
}

function calendarWith(tracks: Track[], status: CalendarSummary['status'] = 'draft'): CalendarDetail {
  return { ...summaryWith(tracks, status), tracks }
}

/** The server, one reply per route; a reply can be held back to land after other ones. */
function serve(routes: Record<string, () => Reply | Promise<Reply>>) {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const route = routes[`${init?.method ?? 'GET'} ${String(input)}`]
      if (!route) return Response.json({ error: 'not_found' }, { status: 404 })
      const reply = await route()
      return Response.json(reply.body, { status: reply.status })
    }),
  )
}

function heldBack() {
  let release: (reply: Reply) => void = () => {}
  const reply = new Promise<Reply>((resolve) => {
    release = resolve
  })
  return { reply, release }
}

const ids = (calendar: CalendarDetail | null) => calendar?.tracks.map((track) => track.id)

async function studioWith(tracks: Track[]) {
  const rendered = renderHook(() => useStudio(1))
  await waitFor(() => expect(ids(rendered.result.current.calendar)).toEqual(tracks.map((track) => track.id)))
  return rendered.result
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('the studio song list under slow replies', () => {
  it('lists a song once when its add reply lands after a reply that already holds it', async () => {
    serve({
      'GET /api/calendars/1': () => ({ status: 200, body: calendarWith([song(1, 1)]) }),
      'POST /api/calendars/1/shuffle': () => ({ status: 200, body: calendarWith([song(1, 2), song(2, 1)]) }),
    })
    const studio = await studioWith([song(1, 1)])
    await act(() => studio.current.shuffle())
    act(() => studio.current.trackAdded(song(2, 3)))
    expect(ids(studio.current.calendar)).toEqual([1, 2])
    // The shuffle's reply is newer than the add's: the song stays on the day the shuffle gave it.
    expect(studio.current.calendar?.tracks.find((track) => track.id === 2)?.day).toBe(1)
    expect(studio.current.calendar?.track_count).toBe(2)
  })

  it.each([
    ['publishing', 'POST /api/calendars/1/publish', 'published' as const],
    ['unpublishing', 'POST /api/calendars/1/unpublish', 'draft' as const],
  ])('keeps a song added while %s', async (_action, route, status) => {
    const server = heldBack()
    serve({
      'GET /api/calendars/1': () => ({ status: 200, body: calendarWith([song(1, 1)], status === 'draft' ? 'published' : 'draft') }),
      [route]: () => server.reply,
    })
    const studio = await studioWith([song(1, 1)])
    const editUrls: (string | null)[] = []
    let action: Promise<void> = Promise.resolve()
    act(() => {
      action = status === 'published' ? studio.current.publish((editUrl) => editUrls.push(editUrl)) : studio.current.unpublish()
    })
    act(() => studio.current.trackAdded(song(2, 2)))
    const summary = summaryWith([song(1, 1)], status)
    await act(async () => {
      server.release({ status: 200, body: status === 'published' ? { calendar: summary, edit_url: null } : summary })
      await action
    })
    expect(ids(studio.current.calendar)).toEqual([1, 2])
    expect(studio.current.calendar?.status).toBe(status)
    expect(studio.current.calendar?.track_count).toBe(2)
    expect(editUrls).toEqual(status === 'published' ? [null] : [])
  })

  it('keeps a song added while a refused move was on its way, and puts the moved song back', async () => {
    const server = heldBack()
    serve({
      'GET /api/calendars/1': () => ({ status: 200, body: calendarWith([song(1, 1)]) }),
      'PUT /api/calendars/1/order': () => server.reply,
    })
    const studio = await studioWith([song(1, 1)])
    let moving: Promise<void> = Promise.resolve()
    act(() => {
      moving = studio.current.move(1, 5)
    })
    expect(studio.current.calendar?.tracks[0]?.day).toBe(5)
    act(() => studio.current.trackAdded(song(2, 2)))
    await act(async () => {
      server.release({ status: 400, body: { error: 'bad_order', message: 'Send every song of the calendar exactly once.' } })
      await moving
    })
    expect(studio.current.calendar?.tracks.map((track) => [track.id, track.day])).toEqual([
      [1, 1],
      [2, 2],
    ])
    expect(studio.current.error).toBe('Each day holds one song.')
  })
})
