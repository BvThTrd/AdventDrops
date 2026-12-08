import type { Track } from '../../shared/types'
import type { DayAssignment } from './api'

export const TRAY = 'tray'

/** Moves a song to a day (or the tray); the song already on that day takes its old place. */
export function moveTrack(
  tracks: Track[],
  trackId: number,
  target: number | typeof TRAY,
): DayAssignment[] {
  const moving = tracks.find((track) => track.id === trackId)
  if (!moving) return tracks.map((track) => ({ track_id: track.id, day: track.day }))
  const targetDay = target === TRAY ? null : target
  return tracks.map((track) => {
    if (track.id === trackId) return { track_id: track.id, day: targetDay }
    if (targetDay !== null && track.day === targetDay) return { track_id: track.id, day: moving.day }
    return { track_id: track.id, day: track.day }
  })
}

export function applyAssignment(tracks: Track[], assignment: DayAssignment[]): Track[] {
  const days = new Map(assignment.map((item) => [item.track_id, item.day]))
  return tracks.map((track) => ({ ...track, day: days.has(track.id) ? (days.get(track.id) ?? null) : track.day }))
}

// A link with its scheme, a Spotify URI, or a bare host and path (open.spotify.com/track/...).
const LINK = /^(https?:\/\/|spotify:)|^[\w-]+(\.[\w-]+)+\//i

/**
 * The links in pasted text, once each. Share buttons copy a sentence around the link ("Listen to
 * ... on #SoundCloud https://on.soundcloud.com/..."): its words are left out.
 */
export function splitLinks(text: string): string[] {
  return [...new Set(text.split(/\s+/).filter((word) => LINK.test(word)))]
}

/** The link in what was pasted into a one-link field, even when the share text came with it. */
export function linkIn(text: string): string {
  return /https?:\/\/\S+/i.exec(text)?.[0] ?? text
}
