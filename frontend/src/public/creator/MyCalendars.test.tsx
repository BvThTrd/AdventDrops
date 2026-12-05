import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import type { CalendarSummary } from '../../shared/types'
import { loadReceived, rememberReceived, saveOpened } from '../friend/storage'
import { MyCalendars } from './MyCalendars'

const SESSION = { active: true, can_create: true, uses_left: 1, has_invite: true }
// John made this calendar, then opened its share link himself.
const OWN = { slug: 'JohnOwn00001', title: 'Christmas songs', from_name: 'John', start_date: '2026-12-01', day_count: 24 }
const FROM_MICHELLE = { slug: 'Michelle0002', title: 'Winter mix', from_name: 'Michelle', start_date: '2026-12-01', day_count: 12 }
const CREATED: CalendarSummary = {
  ...OWN,
  id: 1,
  message: '',
  layout: 'scrambled',
  unlock_mode: 'local',
  fixed_tz: null,
  status: 'published',
  created_at: '2026-11-20T10:00:00Z',
  published_at: '2026-11-21T10:00:00Z',
  share_url: `https://example.test/c/${OWN.slug}`,
  has_edit_link: false,
  track_count: 24,
  placed_count: 24,
}

function Address() {
  const location = useLocation()
  return <output data-testid="address">{location.pathname + location.search}</output>
}

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/my" element={<MyCalendars />} />
        <Route path="/c/:slug" element={<p>calendar page</p>} />
      </Routes>
      <Address />
    </MemoryRouter>,
  )
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
beforeEach(() => {
  window.localStorage.clear()
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input) => (String(input) === '/api/session' ? Response.json(SESSION) : Response.json([CREATED]))),
  )
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('my calendars', () => {
  it('lists the calendars made with the invite and, in their own tab, those friends sent', async () => {
    rememberReceived(OWN)
    rememberReceived(FROM_MICHELLE)
    saveOpened(FROM_MICHELLE.slug, new Set([1, 2, 3]))
    renderAt('/my')

    const created = await screen.findByRole('tab', { name: 'Created (1)' })
    // The creator's own share link is not a calendar received.
    const received = screen.getByRole('tab', { name: 'Received (1)' })
    expect(created.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel', { name: 'Created (1)' }).textContent).toContain('Christmas songs')

    fireEvent.click(received)
    const panel = screen.getByRole('tabpanel', { name: 'Received (1)' })
    expect(panel.textContent).toContain('Winter mix')
    expect(panel.textContent).toContain('From Michelle')
    expect(panel.textContent).toContain('3/12 days opened')
    expect(panel.textContent).not.toContain('Christmas songs')
    expect(screen.getByTestId('address').textContent).toBe('/my?tab=received')
    expect(document.title).toBe('Received \u00b7 My calendars')

    fireEvent.click(screen.getByRole('link', { name: 'Open' }))
    expect(screen.getByTestId('address').textContent).toBe(`/c/${FROM_MICHELLE.slug}`)
  })

  it('opens on the received list from the address and moves between tabs with the arrow keys', async () => {
    renderAt('/my?tab=received')
    const received = await screen.findByRole('tab', { name: 'Received (0)' })
    expect(received.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel').textContent).toContain('once you open their link in this browser')

    fireEvent.keyDown(received, { key: 'ArrowLeft' })
    const created = screen.getByRole('tab', { name: 'Created (1)' })
    expect(created.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(created)
    expect(created.getAttribute('tabindex')).toBe('0')
    expect(received.getAttribute('tabindex')).toBe('-1')
    expect(screen.getByTestId('address').textContent).toBe('/my')
  })

  it('takes a calendar off the list and keeps the keyboard on the tab', async () => {
    rememberReceived(FROM_MICHELLE)
    renderAt('/my?tab=received')
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Winter mix from this list' }))

    expect(loadReceived()).toEqual([])
    const received = screen.getByRole('tab', { name: 'Received (0)' })
    expect(document.activeElement).toBe(received)
  })
})
