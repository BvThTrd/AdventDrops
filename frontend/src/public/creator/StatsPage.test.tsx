import { cleanup, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import type { CalendarDetail, CalendarStats, Track } from '../../shared/types'
import { StatsPage } from './StatsPage'

const TRACK: Track = {
  id: 7,
  day: 1,
  pinned: false,
  source_url: 'https://www.deezer.com/track/1',
  source_platform: 'deezer',
  title: 'Last Christmas',
  artist: 'Wham!',
  artwork_url: null,
  duration_ms: null,
  note: '',
  links: {},
}
const CALENDAR: CalendarDetail = {
  id: 1,
  slug: 'JohnOwn00001',
  title: 'Christmas songs',
  from_name: 'John',
  message: '',
  start_date: '2026-12-01',
  day_count: 24,
  layout: 'scrambled',
  unlock_mode: 'local',
  fixed_tz: null,
  status: 'published',
  created_at: '2026-11-20T10:00:00Z',
  published_at: '2026-11-21T10:00:00Z',
  share_url: 'https://example.test/c/JohnOwn00001',
  has_edit_link: false,
  track_count: 1,
  placed_count: 1,
  tracks: [TRACK],
}
const NO_SCORES = { count: 0, average: null, distribution: [0, 0, 0, 0, 0] }
const OPENED_NOT_RATED: CalendarStats = { opens: 3, listeners: 0, overall: NO_SCORES, tracks: [{ track_id: 7, opens: 3, ...NO_SCORES }] }
const RATED_SCORES = { count: 1, average: 5, distribution: [0, 0, 0, 0, 1] }
const RATED: CalendarStats = { opens: 3, listeners: 1, overall: RATED_SCORES, tracks: [{ track_id: 7, opens: 3, ...RATED_SCORES }] }

function serve(stats: CalendarStats) {
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url === '/api/calendars/1') return Response.json(CALENDAR)
      if (url === '/api/calendars/1/stats') return Response.json(stats)
      return Response.json({ code: 'not_found', message: 'Not found.' }, { status: 404 })
    }),
  )
}

function renderStats() {
  return render(
    <MemoryRouter initialEntries={['/studio/1/stats']}>
      <Routes>
        <Route path="/studio/:id/stats" element={<StatsPage />} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('stats page', () => {
  it('says plainly that nobody has rated yet, in the ratings and above the songs', async () => {
    serve(OPENED_NOT_RATED)
    renderStats()
    const ratings = await screen.findByRole('region', { name: "Friends' ratings" })
    expect(ratings.textContent).toContain('No ratings yet')
    expect(screen.getByText(/No one has rated a song yet/)).toBeTruthy()
    expect(screen.getByRole('table')).toBeTruthy()
  })

  it('drops the notice once a song is rated', async () => {
    serve(RATED)
    renderStats()
    const ratings = await screen.findByRole('region', { name: "Friends' ratings" })
    expect(ratings.textContent).not.toContain('No ratings yet')
    expect(screen.queryByText(/No one has rated a song yet/)).toBeNull()
  })
})
