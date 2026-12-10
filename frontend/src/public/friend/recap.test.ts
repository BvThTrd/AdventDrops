import { describe, expect, it } from 'vitest'
import type { PublicTrack, Tile } from '../../shared/types'
import { calendarOver, playlistText, recapDrops, recapSummary } from './recap'

const track = (title: string, url?: string): PublicTrack => ({
  title,
  artist: 'Artist',
  artwork_url: null,
  duration_ms: null,
  note: '',
  links: url ? { spotify: { url, badge: 'exact' } } : {},
  embeds: {},
  songlink_url: null,
})
const out = (day: number, song: PublicTrack | null): Tile => ({ day, state: 'unlocked', unlock_at: '2026-12-01T05:00:00Z', track: song })
const locked = (day: number): Tile => ({ day, state: 'locked', unlock_at: '2026-12-30T05:00:00Z', booked: true })

describe('the end-of-calendar recap', () => {
  it('begins once every day is out, and never on an empty or unfinished calendar', () => {
    expect(calendarOver([])).toBe(false)
    expect(calendarOver([out(1, track('A')), locked(2)])).toBe(false)
    expect(calendarOver([out(1, track('A')), out(2, null)])).toBe(true)
  })

  it('lists the songs in day order and skips days with no song', () => {
    const drops = recapDrops([out(3, track('C')), out(2, null), out(1, track('A'))])
    expect(drops.map((tile) => tile.day)).toEqual([1, 3])
  })

  it('counts what the friend opened and rated, and averages only the rated songs', () => {
    const drops = recapDrops([out(1, track('A')), out(2, track('B')), out(3, track('C'))])
    expect(recapSummary(drops, new Set([1, 2]), { 1: 5, 2: 4 })).toEqual({ total: 3, opened: 2, rated: 2, average: 4.5 })
    expect(recapSummary(drops, new Set(), {})).toEqual({ total: 3, opened: 0, rated: 0, average: null })
  })

  it('writes one line per song with its link on the chosen platform, none when the platform has no link', () => {
    const drops = recapDrops([out(1, track('A', 'https://open.spotify.com/track/1')), out(2, track('B'))])
    expect(playlistText('Noel', 'John', drops, 'spotify')).toBe(
      'Noel - John\n\n01. A - Artist\n    https://open.spotify.com/track/1\n02. B - Artist\n',
    )
    expect(playlistText('Noel', 'John', drops, null)).toContain('https://open.spotify.com/track/1')
    expect(playlistText('Noel', 'John', drops, 'deezer')).not.toContain('https://')
  })
})
