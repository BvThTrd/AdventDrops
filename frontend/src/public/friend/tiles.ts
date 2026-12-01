import type { PlatformKey, PublicTrack, Tile } from '../../shared/types'

export type TileStatus = 'locked' | 'today' | 'missed' | 'opened' | 'empty'

const DAY_MS = 24 * 60 * 60 * 1000

function hash(text: string): number {
  let value = 2166136261
  for (let index = 0; index < text.length; index++) {
    value ^= text.charCodeAt(index)
    value = Math.imul(value, 16777619)
  }
  return value >>> 0
}

/** mulberry32: small, deterministic, good enough to scramble tiles the same way for everyone. */
export function seededRandom(seed: string): () => number {
  let state = hash(seed)
  return () => {
    state = (state + 0x6d2b79f5) >>> 0
    let mixed = state
    mixed = Math.imul(mixed ^ (mixed >>> 15), mixed | 1)
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), mixed | 61)
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296
  }
}

export function tileOrder(tiles: Tile[], slug: string, scrambled: boolean): Tile[] {
  if (!scrambled) return tiles
  const random = seededRandom(slug)
  const order = [...tiles]
  for (let index = order.length - 1; index > 0; index--) {
    const swap = Math.floor(random() * (index + 1))
    const current = order[index]
    const other = order[swap]
    if (current && other) {
      order[index] = other
      order[swap] = current
    }
  }
  return order
}

export function tileSize(day: number, dayCount: number, slug: string): 'big' | 'wide' | 'normal' {
  if (day === dayCount) return 'big'
  return seededRandom(`${slug}:${day}`)() < 0.18 ? 'wide' : 'normal'
}

export function tileStatus(tile: Tile, opened: Set<number>, now: number): TileStatus {
  if (tile.state === 'locked') return 'locked'
  if (tile.track === null) return 'empty'
  if (opened.has(tile.day)) return 'opened'
  return now - Date.parse(tile.unlock_at) < DAY_MS ? 'today' : 'missed'
}

export function countdown(unlockAt: string, now: number): { days: number; hours: number; minutes: number } {
  const remaining = Math.max(0, Date.parse(unlockAt) - now)
  return {
    days: Math.floor(remaining / DAY_MS),
    hours: Math.floor((remaining % DAY_MS) / 3_600_000),
    minutes: Math.floor((remaining % 3_600_000) / 60_000),
  }
}

export function nextUnlock(tiles: Tile[]): number | null {
  const times = tiles.filter((tile) => tile.state === 'locked').map((tile) => Date.parse(tile.unlock_at))
  return times.length > 0 ? Math.min(...times) : null
}

export const EMBED_PREFERENCE: readonly PlatformKey[] = ['youtube', 'spotify', 'deezer', 'apple_music', 'soundcloud', 'tidal']

export function bestEmbed(track: PublicTrack, preferred: PlatformKey | null): { platform: PlatformKey; url: string } | null {
  const order = preferred ? [preferred, ...EMBED_PREFERENCE] : EMBED_PREFERENCE
  for (const platform of order) {
    const url = track.embeds[platform === 'youtube_music' ? 'youtube' : platform] ?? track.embeds[platform]
    if (url) return { platform, url }
  }
  return null
}
