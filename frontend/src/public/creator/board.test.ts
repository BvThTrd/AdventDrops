import { describe, expect, it } from 'vitest'
import type { Track } from '../../shared/types'
import { applyAssignment, moveTrack, splitLinks, TRAY } from './board'

function track(id: number, day: number | null): Track {
  return {
    id,
    day,
    pinned: false,
    source_url: '',
    source_platform: 'deezer',
    title: `Song ${id}`,
    artist: 'Artist',
    artwork_url: null,
    duration_ms: null,
    note: '',
    links: {},
  }
}

describe('day board', () => {
  const tracks = [track(1, 1), track(2, 2), track(3, null)]

  it('swaps two songs', () => {
    expect(moveTrack(tracks, 1, 2)).toEqual([
      { track_id: 1, day: 2 },
      { track_id: 2, day: 1 },
      { track_id: 3, day: null },
    ])
  })

  it('moves a song from the tray onto a taken day, sending the other to the tray', () => {
    expect(moveTrack(tracks, 3, 1)).toEqual([
      { track_id: 1, day: null },
      { track_id: 2, day: 2 },
      { track_id: 3, day: 1 },
    ])
  })

  it('moves a song to an empty day or back to the tray', () => {
    expect(moveTrack(tracks, 2, 5)[1]).toEqual({ track_id: 2, day: 5 })
    expect(moveTrack(tracks, 1, TRAY)[0]).toEqual({ track_id: 1, day: null })
  })

  it('applies an assignment', () => {
    expect(applyAssignment(tracks, moveTrack(tracks, 1, 2)).map((item) => item.day)).toEqual([2, 1, null])
  })

  it('splits pasted links and drops duplicates', () => {
    expect(splitLinks('https://a.test/1\n\n  https://b.test/2 https://a.test/1\r\n')).toEqual([
      'https://a.test/1',
      'https://b.test/2',
    ])
  })
})
