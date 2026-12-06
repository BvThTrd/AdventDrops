import { describe, expect, it } from 'vitest'
import type { Track } from '../../shared/types'
import { applyAssignment, linkIn, moveTrack, splitLinks, TRAY } from './board'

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

  it('keeps only the links of a share text, with or without their scheme', () => {
    const shared = 'Listen to MANEATER (edit) by John on #SoundCloud\nhttps://on.soundcloud.com/5E5WdCmLKgAt5680Wy'
    expect(splitLinks(shared)).toEqual(['https://on.soundcloud.com/5E5WdCmLKgAt5680Wy'])
    expect(splitLinks('open.spotify.com/track/abc spotify:track:xyz deezer')).toEqual(['open.spotify.com/track/abc', 'spotify:track:xyz'])
  })

  it('finds the link in a one-link field, even glued to the share text', () => {
    // A one-line field drops the line break between the sentence and the link.
    expect(linkIn('Listen to MANEATER on #SoundCloudhttps://on.soundcloud.com/5E5Wd')).toBe('https://on.soundcloud.com/5E5Wd')
    expect(linkIn('https://music.youtube.com/watch?v=KIvFdEwmOUM&si=x')).toBe('https://music.youtube.com/watch?v=KIvFdEwmOUM&si=x')
    expect(linkIn('')).toBe('')
  })
})
