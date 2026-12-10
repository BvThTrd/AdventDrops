import type { CalendarStats, ScoreStats, Track, TrackStats } from '../../shared/types'
import type { Score } from '../friend/scores'

export type SongOrder = 'order' | 'opened' | 'best'
export type SongRow = { track: Track; stats: TrackStats | null }
export type CountScale = { top: number; ticks: number[] }

const UNPLACED = 99

export function faceFor(average: number): Score {
  return Math.min(5, Math.max(1, Math.round(average))) as Score
}

export function formatAverage(average: number, language: string): string {
  return new Intl.NumberFormat(language, { minimumFractionDigits: 1, maximumFractionDigits: 1 }).format(average)
}

/** Songs on a day, plus unplaced songs that were opened or rated; in running order, most opened or best rated first. */
export function songRows(tracks: Track[], stats: CalendarStats, order: SongOrder): SongRow[] {
  const byTrack = new Map(stats.tracks.map((entry) => [entry.track_id, entry]))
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
      if (order === 'opened') {
        const more = (right.stats?.opens ?? 0) - (left.stats?.opens ?? 0)
        if (more !== 0) return more
      }
      return position(left) - position(right) || left.track.id - right.track.id
    })
}

/** Average per day, for the rated songs placed on a day. */
export function averagesByDay(tracks: Track[], stats: CalendarStats): Map<number, ScoreStats> {
  const byTrack = new Map(stats.tracks.map((entry) => [entry.track_id, entry]))
  const days = new Map<number, ScoreStats>()
  for (const track of tracks) {
    const entry = byTrack.get(track.id)
    if (track.day !== null && entry && entry.average !== null) days.set(track.day, entry)
  }
  return days
}

/** Opens per day, for the opened songs placed on a day. */
export function opensByDay(tracks: Track[], stats: CalendarStats): Map<number, number> {
  const byTrack = new Map(stats.tracks.map((entry) => [entry.track_id, entry.opens]))
  const days = new Map<number, number>()
  for (const track of tracks) {
    const opens = byTrack.get(track.id) ?? 0
    if (track.day !== null && opens > 0) days.set(track.day, opens)
  }
  return days
}

/** A count axis from 0: a round top at or above the largest value, with 2 to 5 evenly spaced ticks. */
export function countScale(largest: number): CountScale {
  const step = largest <= 4 ? 1 : roundStep(largest / 4)
  const top = Math.max(step, Math.ceil(largest / step) * step)
  return { top, ticks: Array.from({ length: top / step + 1 }, (_, index) => index * step) }
}

function roundStep(rough: number): number {
  const power = 10 ** Math.floor(Math.log10(rough))
  return [1, 2, 5, 10].map((factor) => factor * power).find((step) => step >= rough) ?? 10 * power
}

/** Day labels under a chart: every day when there are few, otherwise the first, every fifth and the last. */
export function dayTicks(dayCount: number): Set<number> {
  if (dayCount <= 12) return new Set(Array.from({ length: dayCount }, (_, index) => index + 1))
  const ticks = new Set([1, dayCount])
  for (let day = 5; dayCount - day >= 3; day += 5) ticks.add(day)
  return ticks
}

export type Highlights = { podium: SongRow[]; busiest: { track: Track; opens: number } | null }

/** The best three songs (rated by at least two friends) and the most opened day, for the final tally. */
export function recapHighlights(tracks: Track[], stats: CalendarStats): Highlights {
  const rows = songRows(tracks, stats, 'best')
  const podium = rows.filter((row) => row.track.day !== null && row.stats !== null && row.stats.average !== null && row.stats.count >= 2).slice(0, 3)
  let busiest: Highlights['busiest'] = null
  for (const row of songRows(tracks, stats, 'order')) {
    const opens = row.stats?.opens ?? 0
    if (row.track.day !== null && opens > 0 && (busiest === null || opens > busiest.opens)) busiest = { track: row.track, opens }
  }
  return { podium, busiest }
}
