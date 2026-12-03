import { seededRandom } from '../../shared/random'
import type { PlatformKey, PublicTrack, Tile } from '../../shared/types'

export type TileStatus = 'locked' | 'unbooked' | 'today' | 'missed' | 'opened' | 'empty'

const DAY_MS = 24 * 60 * 60 * 1000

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

/** Billing, as on a lineup poster: the last day headlines and the three days before it come next. */
export function tileSize(day: number, dayCount: number): 'big' | 'wide' | 'normal' {
  if (day === dayCount) return 'big'
  return dayCount >= 8 && day >= dayCount - 3 ? 'wide' : 'normal'
}

/**
 * Breaks a name at the space nearest its middle, for a slot too narrow to bill it on one line.
 * Set on one line (white-space: nowrap) the break reads as an ordinary space.
 */
export function balanced(text: string): string {
  const middle = text.length / 2
  let best = -1
  for (let index = text.indexOf(' '); index !== -1; index = text.indexOf(' ', index + 1)) {
    if (best === -1 || Math.abs(index - middle) < Math.abs(best - middle)) best = index
  }
  return best === -1 ? text : `${text.slice(0, best)}\n${text.slice(best + 1)}`
}

export function tileStatus(tile: Tile, opened: Set<number>, now: number): TileStatus {
  if (tile.state === 'locked') return tile.booked ? 'locked' : 'unbooked'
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
