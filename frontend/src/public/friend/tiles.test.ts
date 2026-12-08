import { describe, expect, it } from 'vitest'
import type { PublicTrack, Tile } from '../../shared/types'
import { seededRandom } from '../../shared/random'
import { balanced, bestEmbed, countdown, nextUnlock, tileOrder, tileSize, tileStatus } from './tiles'

const TRACK: PublicTrack = {
  title: 'Song',
  artist: 'Artist',
  artwork_url: null,
  duration_ms: null,
  note: '',
  links: {},
  embeds: { deezer: 'https://widget.deezer.com/widget/dark/track/1', youtube: 'https://www.youtube-nocookie.com/embed/x' },
  songlink_url: null,
}

function tiles(count: number): Tile[] {
  return Array.from({ length: count }, (_, index) => ({
    day: index + 1,
    state: 'locked' as const,
    unlock_at: new Date(Date.UTC(2026, 11, index + 1, 5)).toISOString(),
    booked: true,
  }))
}

describe('friend tiles', () => {
  it('scrambles the same way for everyone, and differently per calendar', () => {
    const first = tileOrder(tiles(24), 'AbCdEfGh1234', true).map((tile) => tile.day)
    const again = tileOrder(tiles(24), 'AbCdEfGh1234', true).map((tile) => tile.day)
    const other = tileOrder(tiles(24), 'ZzZzZzZz9999', true).map((tile) => tile.day)
    expect(first).toEqual(again)
    expect(first).not.toEqual(other)
    expect([...first].sort((a, b) => a - b)).toEqual(Array.from({ length: 24 }, (_, index) => index + 1))
  })

  it('sets a calendar in order climbing, from day 1 at the bottom to the last day on top', () => {
    expect(tileOrder(tiles(5), 'AbCdEfGh1234', false).map((tile) => tile.day)).toEqual([5, 4, 3, 2, 1])
  })

  it('bills the last day as headliner, the four days before it next, then the four before those', () => {
    const billing = (dayCount: number) => Array.from({ length: dayCount }, (_, index) => tileSize(dayCount - index, dayCount))
    expect(billing(24)).toEqual(['big', ...Array<string>(4).fill('wide'), ...Array<string>(4).fill('mid'), ...Array<string>(15).fill('normal')])
    // A tier needs at least three acts under it.
    expect(billing(12)).toEqual(['big', 'wide', 'wide', 'wide', 'wide', 'mid', 'mid', 'mid', 'mid', 'normal', 'normal', 'normal'])
    expect(billing(11)).toEqual(['big', 'wide', 'wide', 'wide', 'wide', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal'])
    expect(billing(8)).toEqual(['big', 'wide', 'wide', 'wide', 'wide', 'normal', 'normal', 'normal'])
    expect(billing(7)).toEqual(['big', 'normal', 'normal', 'normal', 'normal', 'normal', 'normal'])
    expect(billing(1)).toEqual(['big'])
  })

  it('breaks a long name at the space nearest its middle', () => {
    expect(balanced('Bing Crosby & The Andrews Sisters')).toBe('Bing Crosby & The\nAndrews Sisters')
    expect(balanced('Out now')).toBe('Out\nnow')
    expect(balanced('Pentatonix')).toBe('Pentatonix')
  })

  it('tells today from missed, opened and empty days', () => {
    const unlockAt = '2026-12-03T05:00:00.000Z'
    const opened = new Set([1])
    const now = Date.parse('2026-12-03T12:00:00Z')
    expect(tileStatus({ day: 3, state: 'unlocked', unlock_at: unlockAt, track: TRACK }, opened, now)).toBe('today')
    expect(tileStatus({ day: 3, state: 'unlocked', unlock_at: unlockAt, track: TRACK }, opened, now + 2 * 86_400_000)).toBe('missed')
    expect(tileStatus({ day: 1, state: 'unlocked', unlock_at: unlockAt, track: TRACK }, opened, now)).toBe('opened')
    expect(tileStatus({ day: 2, state: 'unlocked', unlock_at: unlockAt, track: null }, opened, now)).toBe('empty')
    expect(tileStatus({ day: 9, state: 'locked', unlock_at: unlockAt, booked: true }, opened, now)).toBe('locked')
    expect(tileStatus({ day: 9, state: 'locked', unlock_at: unlockAt, booked: false }, opened, now)).toBe('unbooked')
  })

  it('counts down and finds the next unlock', () => {
    const now = Date.parse('2026-12-01T00:00:00Z')
    expect(countdown('2026-12-02T03:30:00Z', now)).toEqual({ days: 1, hours: 3, minutes: 30 })
    expect(countdown('2026-11-30T00:00:00Z', now)).toEqual({ days: 0, hours: 0, minutes: 0 })
    expect(nextUnlock(tiles(3))).toBe(Date.parse(tiles(3)[0]!.unlock_at))
  })

  it('prefers the friend platform player, then a sensible default', () => {
    expect(bestEmbed(TRACK, 'deezer')?.platform).toBe('deezer')
    expect(bestEmbed(TRACK, 'youtube_music')?.url).toContain('youtube-nocookie')
    expect(bestEmbed(TRACK, null)?.platform).toBe('youtube')
    expect(bestEmbed({ ...TRACK, embeds: {} }, null)).toBeNull()
  })

  it('has a stable seeded random', () => {
    const random = seededRandom('seed')
    const values = [random(), random(), random()]
    const again = seededRandom('seed')
    expect([again(), again(), again()]).toEqual(values)
    expect(values.every((value) => value >= 0 && value < 1)).toBe(true)
  })
})
