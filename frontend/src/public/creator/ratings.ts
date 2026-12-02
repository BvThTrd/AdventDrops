import type { CalendarRatings, ScoreStats, Track } from '../../shared/types'
import type { Score } from '../friend/scores'

export type SongOrder = 'order' | 'best'
export type SongRow = { track: Track; stats: ScoreStats | null }

const UNPLACED = 99

export function faceFor(average: number): Score {
  return Math.min(5, Math.max(1, Math.round(average))) as Score
}

export function formatAverage(average: number, language: string): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(average)
}

/** Songs on a day, plus unplaced songs that still carry ratings; best first, or in running order. */
export function songRows(tracks: Track[], ratings: CalendarRatings, order: SongOrder): SongRow[] {
  const byTrack = new Map(ratings.tracks.map((entry) => [entry.track_id, entry]))
  const position = (row: SongRow) => row.track.day ?? UNPLACED
  return tracks
    .filter((track) => track.day !== null || byTrack.has(track.id))
    .map((track) => ({ track, stats: byTrack.get(track.id) ?? null }))
    .sort((left, right) => {
      if (order === 'best') {
        const better = (right.stats?.average ?? 0) - (left.stats?.average ?? 0)
        if (better !== 0) return better
        const louder = (right.stats?.count ?? 0) - (left.stats?.count ?? 0)
        if (louder !== 0) return louder
      }
      return position(left) - position(right) || left.track.id - right.track.id
    })
}

/** Average per day for the songs placed on a day. */
export function averagesByDay(tracks: Track[], ratings: CalendarRatings): Map<number, ScoreStats> {
  const byTrack = new Map(ratings.tracks.map((entry) => [entry.track_id, entry]))
  const days = new Map<number, ScoreStats>()
  for (const track of tracks) {
    const stats = byTrack.get(track.id)
    if (track.day !== null && stats && stats.average !== null) days.set(track.day, stats)
  }
  return days
}

/** Day labels under the chart: every day when there are few, otherwise the first, every fifth and the last. */
export function dayTicks(dayCount: number): Set<number> {
  if (dayCount <= 12) return new Set(Array.from({ length: dayCount }, (_, index) => index + 1))
  const ticks = new Set([1, dayCount])
  for (let day = 5; dayCount - day >= 3; day += 5) ticks.add(day)
  return ticks
}
