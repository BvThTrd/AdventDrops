import { describe, expect, it } from 'vitest'
import type { PublicTrack, Tile } from '../../shared/types'
import { calendarOver, copyableList, recapDrops, recapSummary, youtubeQueue } from './recap'

const track = (title: string, video?: string, artist = 'Artist'): PublicTrack => ({
  title,
  artist,
  artwork_url: null,
  duration_ms: null,
  note: '',
  links: {},
  embeds: video ? { youtube: `https://www.youtube-nocookie.com/embed/${video}` } : {},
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

  it('builds one YouTube queue from the songs that have a video, in day order', () => {
    const drops = recapDrops([out(3, track('C', 'ccccccccccc')), out(1, track('A', 'aaaaaaaaaaa')), out(2, track('B')), out(4, null)])
    expect(youtubeQueue(drops)).toEqual({
      url: 'https://www.youtube.com/watch_videos?video_ids=aaaaaaaaaaa,ccccccccccc',
      count: 2,
    })
  })

  it('reads the video of a YouTube Music song too, and counts a repeated video once', () => {
    const music = (video: string): PublicTrack => ({ ...track('M'), embeds: { youtube_music: `https://www.youtube-nocookie.com/embed/${video}` } })
    const drops = recapDrops([out(1, music('mmmmmmmmmmm')), out(2, track('A', 'aaaaaaaaaaa')), out(3, track('A again', 'aaaaaaaaaaa'))])
    expect(youtubeQueue(drops)?.count).toBe(2)
  })

  it('offers no queue when fewer than two songs have a video', () => {
    expect(youtubeQueue(recapDrops([out(1, track('A', 'aaaaaaaaaaa')), out(2, track('B'))]))).toBeNull()
    expect(youtubeQueue([])).toBeNull()
  })

  it('stops a queue at the 50 videos YouTube accepts', () => {
    const many = recapDrops(Array.from({ length: 60 }, (_, index) => out(index + 1, track(`S${index}`, `v${String(index).padStart(10, '0')}`))))
    expect(youtubeQueue(many)?.count).toBe(50)
  })

  it('copies one "Artist - Title" per song in day order, skipping empty days', () => {
    const drops = recapDrops([out(2, track('B', undefined, 'Two')), out(1, track('A', undefined, 'One')), out(3, null)])
    expect(copyableList(drops)).toBe('One - A\nTwo - B')
  })
})
