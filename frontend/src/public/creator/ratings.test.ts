import { describe, expect, it } from 'vitest'
import type { CalendarRatings, Track } from '../../shared/types'
import { averagesByDay, dayTicks, faceFor, formatAverage, songRows } from './ratings'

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

const stats = (trackId: number, average: number, count: number) => ({
  track_id: trackId,
  average,
  count,
  distribution: [0, 0, 0, 0, count],
})

const ratings: CalendarRatings = {
  listeners: 3,
  overall: { count: 6, average: 4.2, distribution: [0, 0, 1, 2, 3] },
  tracks: [stats(1, 3.5, 2), stats(2, 4.5, 1), stats(4, 4.5, 3)],
}
const tracks = [track(1, 2), track(2, 1), track(3, 3), track(4, null), track(5, null)]

describe('song rows', () => {
  it('follow the running order, with rated songs that lost their day at the end', () => {
    expect(songRows(tracks, ratings, 'order').map((row) => row.track.id)).toEqual([2, 1, 3, 4])
  })

  it('put the best average first, then the most rated, then songs without a rating', () => {
    expect(songRows(tracks, ratings, 'best').map((row) => row.track.id)).toEqual([4, 2, 1, 3])
  })
})

describe('the day chart', () => {
  it('plots only songs that sit on a day', () => {
    const days = averagesByDay(tracks, ratings)
    expect([...days.keys()].sort()).toEqual([1, 2])
    expect(days.get(2)?.average).toBe(3.5)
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
