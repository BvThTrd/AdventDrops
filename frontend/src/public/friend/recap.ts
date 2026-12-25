import type { PublicTrack, Tile, UnlockedTile } from '../../shared/types'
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

/** YouTube builds a queue from at most this many videos in one link. */
const YOUTUBE_QUEUE_LIMIT = 50

/** The YouTube video of a song, when it has one: both YouTube players embed `.../embed/<id>`. */
function youtubeId(song: PublicTrack): string | null {
  const embed = song.embeds.youtube ?? song.embeds.youtube_music
  return embed?.match(/\/embed\/([A-Za-z0-9_-]{6,20})(?:[/?#]|$)/)?.[1] ?? null
}

/**
 * One link that opens the calendar's songs as a queue on YouTube, which the friend can save as a playlist.
 * `count` is how many songs it holds; null when fewer than two songs have a YouTube version.
 */
export function youtubeQueue(drops: UnlockedTile[]): { url: string; count: number } | null {
  const ids = [...new Set(drops.flatMap((tile) => (tile.track ? [youtubeId(tile.track)] : [])).filter((id): id is string => id !== null))]
  const kept = ids.slice(0, YOUTUBE_QUEUE_LIMIT)
  if (kept.length < 2) return null
  return { url: `https://www.youtube.com/watch_videos?video_ids=${kept.join(',')}`, count: kept.length }
}

/** One "Artist - Title" per line, the shape playlist importers read, in day order. */
export function copyableList(drops: UnlockedTile[]): string {
  return drops.flatMap((tile) => (tile.track ? [`${tile.track.artist} - ${tile.track.title}`] : [])).join('\n')
}
