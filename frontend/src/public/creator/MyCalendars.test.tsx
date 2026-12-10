import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import type { CalendarSummary, ReceivedCalendar } from '../../shared/types'
import { MyCalendars } from './MyCalendars'

const SESSION = { active: true, can_create: true, uses_left: 1, has_invite: true }
const OWN = { slug: 'JohnOwn00001', title: 'Christmas songs', from_name: 'John', start_date: '2026-12-01', day_count: 24 }
const FROM_MICHELLE: ReceivedCalendar = {
  slug: 'Michelle0002',
  title: 'Winter mix',
  from_name: 'Michelle',
  start_date: '2026-12-01',
  day_count: 12,
  opened_at: '2026-12-05T09:00:00Z',
}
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
/** The server: one calendar made with the invite, the calendars it received, and the copies asked for. */
function serve(session = SESSION, received: ReceivedCalendar[] = []) {
  const calls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input)
      calls.push(`${init?.method ?? 'GET'} ${url}`)
      if (url === '/api/session') return Response.json(session)
      if (url === '/api/my/received') return Response.json(received)
      if (url.startsWith('/api/my/received/')) return new Response(null, { status: 204 })
      if (url === `/api/calendars/${CREATED.id}/duplicate`) {
        return Response.json(
          { ...CREATED, id: 2, slug: 'JohnCopy0001', title: 'Christmas songs (1)', status: 'draft', published_at: null, tracks: [] },
          { status: 201 },
        )
      }
      return Response.json([CREATED])
    }),
  )
  return calls
}

beforeEach(() => {
  window.localStorage.clear()
  serve()
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('sharing a published calendar later', () => {
  it('opens the share dialog from the list with the message and the link, and no edit link', async () => {
    renderAt('/my')
    fireEvent.click(await screen.findByRole('button', { name: 'Share Christmas songs' }))

    const dialog = await screen.findByRole('dialog', { name: 'Share your calendar' })
    expect((screen.getByLabelText('Link for your friends') as HTMLInputElement).value).toBe(CREATED.share_url)
    const message = (screen.getByLabelText('Message to send with it') as HTMLInputElement).value
    expect(message).toContain('John made you a musical advent calendar: 24 songs')
    expect(message.endsWith(CREATED.share_url)).toBe(true)
    expect(dialog.textContent).not.toContain('edit link')
    expect(screen.queryByText(/Lost your edit link/)).toBeNull()
  })

  it('offers no Share button for a draft', async () => {
    vi.stubGlobal('fetch', vi.fn<typeof fetch>(async (input) => {
      const url = String(input)
      if (url === '/api/session') return Response.json(SESSION)
      if (url === '/api/my/received') return Response.json([])
      return Response.json([{ ...CREATED, status: 'draft', published_at: null }])
    }))
    renderAt('/my')
    await screen.findByText('Christmas songs')
    expect(screen.queryByRole('button', { name: /^Share / })).toBeNull()
  })
})

describe('my calendars', () => {
  it('lists the calendars made with the invite and, in their own tab, those the invite received', async () => {
    serve(SESSION, [FROM_MICHELLE])
    renderAt('/my')

    const created = await screen.findByRole('tab', { name: 'Created (1)' })
    const received = screen.getByRole('tab', { name: 'Received (1)' })
    expect(created.getAttribute('aria-selected')).toBe('true')
    expect(screen.getByRole('tabpanel', { name: 'Created (1)' }).textContent).toContain('Christmas songs')

    fireEvent.click(received)
    const panel = screen.getByRole('tabpanel', { name: 'Received (1)' })
    expect(panel.textContent).toContain('Winter mix')
    expect(panel.textContent).toContain('From Michelle')
    expect(panel.textContent).toContain('every device signed in with it sees the same one')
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
    expect(screen.getByRole('tabpanel').textContent).toContain('once you open their link while signed in with your invite')

    fireEvent.keyDown(received, { key: 'ArrowLeft' })
    const created = screen.getByRole('tab', { name: 'Created (1)' })
    expect(created.getAttribute('aria-selected')).toBe('true')
    expect(document.activeElement).toBe(created)
    expect(created.getAttribute('tabindex')).toBe('0')
    expect(received.getAttribute('tabindex')).toBe('-1')
    expect(screen.getByTestId('address').textContent).toBe('/my')
  })

  it('takes a calendar off the list of the invite and keeps the keyboard on the tab', async () => {
    const calls = serve(SESSION, [FROM_MICHELLE])
    renderAt('/my?tab=received')
    fireEvent.click(await screen.findByRole('button', { name: 'Remove Winter mix from this list' }))

    const received = screen.getByRole('tab', { name: 'Received (0)' })
    expect(document.activeElement).toBe(received)
    expect(calls).toContain(`DELETE /api/my/received/${FROM_MICHELLE.slug}`)
  })

  it('duplicates a calendar after saying what the copy costs, and lists the copy first', async () => {
    const calls = serve({ ...SESSION, uses_left: 2 })
    renderAt('/my')
    fireEvent.click(await screen.findByRole('button', { name: 'Duplicate Christmas songs' }))

    const dialog = screen.getByRole('dialog', { name: 'Duplicate \u201cChristmas songs\u201d?' })
    expect(dialog.textContent).toContain('It uses 1 calendar from your invite, leaving 1.')
    expect(calls).not.toContain(`POST /api/calendars/${CREATED.id}/duplicate`)
    const confirm = Array.from(dialog.querySelectorAll('button')).find((button) => button.textContent === 'Duplicate')
    if (!confirm) throw new Error('the dialog has no Duplicate button')
    fireEvent.click(confirm)

    expect(await screen.findByText('\u201cChristmas songs (1)\u201d is ready, as a draft.')).toBeTruthy()
    expect(calls).toContain(`POST /api/calendars/${CREATED.id}/duplicate`)
    expect(screen.queryByRole('dialog')).toBeNull()
    const titles = screen.getAllByRole('listitem').map((row) => row.querySelector('h2')?.textContent)
    expect(titles).toEqual(['Christmas songs (1)', 'Christmas songs'])
    expect(screen.getByRole('tab', { name: 'Created (2)' })).toBeTruthy()
  })

  it('offers no copy once the invite has no calendars left', async () => {
    serve({ active: true, can_create: false, uses_left: 0, has_invite: true })
    renderAt('/my')
    await screen.findByRole('tab', { name: 'Created (1)' })
    expect(screen.queryByRole('button', { name: /^Duplicate/ })).toBeNull()
  })
})
