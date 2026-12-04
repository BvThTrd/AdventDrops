import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import type { Track } from '../../shared/types'
import { PasteBox } from './PasteBox'

const SONG: Track = {
  id: 7,
  day: 3,
  pinned: false,
  source_url: 'https://www.deezer.com/track/7',
  source_platform: 'deezer',
  title: 'Song 7',
  artist: 'Artist',
  artwork_url: null,
  duration_ms: null,
  note: '',
  links: {},
}

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('paste box', () => {
  it('says a song is already in the calendar and hands it back to the board', async () => {
    const fetchMock = vi.fn<typeof fetch>(async () =>
      Response.json(
        { error: 'already_added', message: 'This song is already in the calendar.', track: SONG },
        { status: 409 },
      ),
    )
    vi.stubGlobal('fetch', fetchMock)
    const onAdded = vi.fn()
    render(<PasteBox calendarId={1} onAdded={onAdded} />)
    fireEvent.change(screen.getByLabelText('Add songs'), { target: { value: 'https://www.deezer.com/track/7?utm_source=share' } })
    fireEvent.click(screen.getByRole('button', { name: /^Add songs/ }))
    await waitFor(() => expect(screen.getByText('already in')).toBeTruthy())
    expect(screen.getByText('Artist - Song 7')).toBeTruthy()
    expect(screen.queryByText('failed')).toBeNull()
    expect(onAdded).toHaveBeenCalledWith(SONG)
    expect(fetchMock).toHaveBeenCalledTimes(1)
  })
})
