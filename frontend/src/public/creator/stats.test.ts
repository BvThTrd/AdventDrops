import { describe, expect, it } from 'vitest'
import type { CalendarStats, Track } from '../../shared/types'
import { averagesByDay, countScale, dayTicks, faceFor, formatAverage, opensByDay, recapHighlights, songRows } from './stats'

const track = (id: number, day: number | null): Track => ({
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
})

const entry = (trackId: number, opens: number, average: number | null, count: number) => ({
  track_id: trackId,
  opens,
  average,
  count,
  distribution: [0, 0, 0, 0, count],
})

const stats: CalendarStats = {
  opens: 23,
  listeners: 3,
  overall: { count: 6, average: 4.2, distribution: [0, 0, 1, 2, 3] },
  tracks: [entry(1, 5, 3.5, 2), entry(2, 9, 4.5, 1), entry(3, 7, null, 0), entry(4, 2, 4.5, 3)],
}
const tracks = [track(1, 2), track(2, 1), track(3, 3), track(4, null), track(5, null)]

describe('song rows', () => {
  it('follow the running order, with songs that lost their day after being heard at the end', () => {
    expect(songRows(tracks, stats, 'order').map((row) => row.track.id)).toEqual([2, 1, 3, 4])
  })

  it('put the best average first, then the most rated, then songs without a rating', () => {
    expect(songRows(tracks, stats, 'best').map((row) => row.track.id)).toEqual([4, 2, 1, 3])
  })

  it('put the most opened first', () => {
    expect(songRows(tracks, stats, 'opened').map((row) => row.track.id)).toEqual([2, 3, 1, 4])
  })
})

describe('the day charts', () => {
  it('plot averages only for rated songs that sit on a day', () => {
    const days = averagesByDay(tracks, stats)
    expect([...days.keys()].sort()).toEqual([1, 2])
    expect(days.get(2)?.average).toBe(3.5)
  })

  it('plot opens only for songs that sit on a day', () => {
    expect([...opensByDay(tracks, stats)].sort(([left], [right]) => left - right)).toEqual([
      [1, 9],
      [2, 5],
      [3, 7],
    ])
  })

  it('count opens on a round scale from zero', () => {
    expect(countScale(0)).toEqual({ top: 1, ticks: [0, 1] })
    expect(countScale(3)).toEqual({ top: 3, ticks: [0, 1, 2, 3] })
    expect(countScale(7)).toEqual({ top: 8, ticks: [0, 2, 4, 6, 8] })
    expect(countScale(14)).toEqual({ top: 15, ticks: [0, 5, 10, 15] })
    expect(countScale(40)).toEqual({ top: 40, ticks: [0, 10, 20, 30, 40] })
    expect(countScale(42)).toEqual({ top: 60, ticks: [0, 20, 40, 60] })
    expect(countScale(100)).toEqual({ top: 100, ticks: [0, 50, 100] })
  })

  it('labels every day of a short calendar and every fifth day of a long one', () => {
    expect([...dayTicks(7)]).toEqual([1, 2, 3, 4, 5, 6, 7])
    expect([...dayTicks(24)].sort((a, b) => a - b)).toEqual([1, 5, 10, 15, 20, 24])
    expect([...dayTicks(21)].sort((a, b) => a - b)).toEqual([1, 5, 10, 15, 21])
  })
})

describe('averages', () => {
  it('pick the nearest face', () => {
    expect([1.4, 2.5, 4.49, 4.5, 5].map(faceFor)).toEqual([1, 3, 4, 5, 5])
  })

  it('read with one decimal in the reader language', () => {
    expect(formatAverage(4.25, 'fr')).toBe('4,3')
    expect(formatAverage(4, 'en')).toBe('4.0')
  })
})

describe('the final tally', () => {
  it('ranks only songs on a day that at least two friends rated, best first', () => {
    const rated = [entry(1, 5, 3.5, 2), entry(2, 9, 4.5, 1), entry(3, 7, 4.0, 2), entry(4, 2, 4.5, 3)]
    const highlights = recapHighlights(tracks, { ...stats, tracks: rated })
    expect(highlights.podium.map((row) => row.track.id)).toEqual([3, 1])
  })

  it('names the most opened day, the earliest on a tie, and nothing when nobody opened', () => {
    expect(recapHighlights(tracks, stats).busiest).toMatchObject({ opens: 9, track: { id: 2 } })
    const tied = { ...stats, tracks: [entry(1, 4, null, 0), entry(2, 4, null, 0)] }
    expect(recapHighlights(tracks, tied).busiest?.track.id).toBe(2)
    expect(recapHighlights(tracks, { ...stats, tracks: [] })).toEqual({ podium: [], busiest: null })
  })
})
