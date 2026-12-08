import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import type { CalendarDetail, CalendarInput } from '../../shared/types'
import { CalendarForm } from './CalendarForm'

// What the studio hands the form: the whole calendar, not only its settings.
const CALENDAR: CalendarDetail = {
  id: 1,
  slug: 'JohnOwn00001',
  title: 'Christmas songs',
  from_name: 'John',
  message: 'For Michelle',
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
  track_count: 0,
  placed_count: 0,
  tracks: [],
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(cleanup)

describe('calendar form', () => {
  it('sends only the settings when the studio hands it the whole calendar', () => {
    const onSubmit = vi.fn<(values: CalendarInput) => void>()
    render(<CalendarForm initial={CALENDAR} submitLabel="Save" busy={false} error={null} onSubmit={onSubmit} />)
    fireEvent.change(screen.getByLabelText('Title'), { target: { value: 'Christmas songs 2026' } })
    fireEvent.click(screen.getByRole('button', { name: 'Save' }))

    expect(onSubmit).toHaveBeenCalledWith({
      title: 'Christmas songs 2026',
      from_name: 'John',
      message: 'For Michelle',
      start_date: '2026-12-01',
      day_count: 24,
      layout: 'scrambled',
      unlock_mode: 'local',
      fixed_tz: null,
    })
  })
})
