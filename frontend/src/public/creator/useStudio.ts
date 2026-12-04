import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarDetail, CalendarSummary, Track } from '../../shared/types'
import { errorText } from '../errorText'
import { creatorApi } from './api'
import { applyAssignment, moveTrack, TRAY } from './board'

function withTracks(calendar: CalendarDetail, tracks: Track[]): CalendarDetail {
  return {
    ...calendar,
    tracks,
    track_count: tracks.length,
    placed_count: tracks.filter((track) => track.day !== null).length,
  }
}

/** A reply about the calendar alone lands on the songs as they are now, not as they were when it left. */
function withSummary(calendar: CalendarDetail, summary: CalendarSummary): CalendarDetail {
  return withTracks({ ...calendar, ...summary }, calendar.tracks)
}

/**
 * Replies can land in any order while songs are still being added, so every change applies to the
 * list as it is now: a song a newer reply already brought in is not listed twice, and no song is lost
 * to an older copy of the list.
 */
export function useStudio(calendarId: number) {
  const { t } = useTranslation()
  const [calendar, setCalendar] = useState<CalendarDetail | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const loaded = await creatorApi.get(calendarId)
        if (!cancelled) setCalendar(loaded)
      } catch (caught) {
        if (!cancelled) setError(errorText(caught, t))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [calendarId, t])

  const run = useCallback(
    async (action: () => Promise<void>) => {
      setError(null)
      try {
        await action()
      } catch (caught) {
        setError(errorText(caught, t))
      }
    },
    [t],
  )

  /** A shuffle or a move can bring the song in before its own reply does: that copy is the newer one. */
  const trackAdded = useCallback((track: Track) => {
    setCalendar((current) =>
      current && !current.tracks.some((item) => item.id === track.id)
        ? withTracks(current, [...current.tracks, track])
        : current,
    )
  }, [])

  const trackSaved = useCallback((track: Track) => {
    setCalendar(
      (current) => current && withTracks(current, current.tracks.map((item) => (item.id === track.id ? track : item))),
    )
  }, [])

  const trackRemoved = useCallback(
    (trackId: number) =>
      run(async () => {
        await creatorApi.removeTrack(calendarId, trackId)
        setCalendar((current) => current && withTracks(current, current.tracks.filter((item) => item.id !== trackId)))
      }),
    [calendarId, run],
  )

  const move = useCallback(
    (trackId: number, target: number | typeof TRAY) =>
      run(async () => {
        if (!calendar) return
        const before = calendar.tracks.map((track) => ({ track_id: track.id, day: track.day }))
        const assignment = moveTrack(calendar.tracks, trackId, target)
        setCalendar((current) => current && withTracks(current, applyAssignment(current.tracks, assignment)))
        try {
          setCalendar(await creatorApi.order(calendarId, assignment))
        } catch (caught) {
          // The songs go back to their days; a song added in the meantime stays.
          setCalendar((current) => current && withTracks(current, applyAssignment(current.tracks, before)))
          throw caught
        }
      }),
    [calendar, calendarId, run],
  )

  const shuffle = useCallback(
    () => run(async () => setCalendar(await creatorApi.shuffle(calendarId))),
    [calendarId, run],
  )

  const publish = useCallback(
    (onPublished: (editUrl: string | null) => void) =>
      run(async () => {
        const result = await creatorApi.publish(calendarId)
        setCalendar((current) => current && withSummary(current, result.calendar))
        onPublished(result.edit_url)
      }),
    [calendarId, run],
  )

  const unpublish = useCallback(
    () =>
      run(async () => {
        const summary = await creatorApi.unpublish(calendarId)
        setCalendar((current) => current && withSummary(current, summary))
      }),
    [calendarId, run],
  )

  return {
    calendar,
    setCalendar,
    error,
    setError,
    run,
    trackAdded,
    trackSaved,
    trackRemoved,
    move,
    shuffle,
    publish,
    unpublish,
  }
}
