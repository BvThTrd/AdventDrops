import { seededRandom } from '../../shared/random'
import type { PlatformKey, PublicTrack, Tile } from '../../shared/types'

export type TileStatus = 'locked' | 'unbooked' | 'today' | 'missed' | 'opened' | 'empty'

const DAY_MS = 24 * 60 * 60 * 1000

/**
 * The running order of the poster: scrambled the same way for everyone, or in order, climbing from
 * day 1 at the bottom to the last day on top.
 */
export function tileOrder(tiles: Tile[], slug: string, scrambled: boolean): Tile[] {
  if (!scrambled) return [...tiles].sort((a, b) => b.day - a.day)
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

export type Billing = 'big' | 'wide' | 'mid' | 'normal'

/** Acts in each billing tier under the headliner. */
const TIER = 4

/**
 * Billing, as on a lineup poster: the last day headlines, the four days before it come next, then
 * the four before those a size down. A tier is billed only with at least three days left under it,
 * so a short calendar does not set every act large.
 */
export function tileSize(day: number, dayCount: number): Billing {
  const fromTop = dayCount - day
  if (fromTop === 0) return 'big'
  if (fromTop <= TIER && dayCount >= 2 * TIER) return 'wide'
  if (fromTop <= 2 * TIER && dayCount >= 3 * TIER) return 'mid'
  return 'normal'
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
