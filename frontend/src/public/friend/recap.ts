import type { PlatformKey, Tile, UnlockedTile } from '../../shared/types'
import type { Score } from './scores'

/** Every day is out: the last midnight has passed in the friend's own time zone. */
export function calendarOver(tiles: Tile[]): boolean {
  return tiles.length > 0 && tiles.every((tile) => tile.state === 'unlocked')
}

/** The songs of the calendar in day order, days still empty left out. */
export function recapDrops(tiles: Tile[]): UnlockedTile[] {
  return tiles
    .filter((tile): tile is UnlockedTile => tile.state === 'unlocked' && tile.track !== null)
    .sort((left, right) => left.day - right.day)
}

export type RecapSummary = { total: number; opened: number; rated: number; average: number | null }

export function recapSummary(drops: UnlockedTile[], opened: Set<number>, ratings: Partial<Record<number, Score>>): RecapSummary {
  const scores = drops.flatMap((tile) => {
    const score = ratings[tile.day]
    return score === undefined ? [] : [score]
  })
  const sum = scores.reduce<number>((total, score) => total + score, 0)
  return {
    total: drops.length,
    opened: drops.filter((tile) => opened.has(tile.day)).length,
    rated: scores.length,
    average: scores.length === 0 ? null : sum / scores.length,
  }
}

/** A plain list to keep or share: one song per line, then its link on the friend's platform. */
export function playlistText(title: string, fromName: string, drops: UnlockedTile[], platform: PlatformKey | null): string {
  const lines = [`${title} - ${fromName}`, '']
  for (const tile of drops) {
    const track = tile.track
    if (!track) continue
    lines.push(`${String(tile.day).padStart(2, '0')}. ${track.title} - ${track.artist}`)
    const link = track.links[platform ?? 'spotify']
    if (link) lines.push(`    ${link.url}`)
  }
  return `${lines.join('\n')}\n`
}
