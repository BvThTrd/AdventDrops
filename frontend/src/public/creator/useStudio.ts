import { useCallback, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarDetail, Track } from '../../shared/types'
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

  const trackAdded = useCallback((track: Track) => {
    setCalendar((current) => current && withTracks(current, [...current.tracks, track]))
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
        const assignment = moveTrack(calendar.tracks, trackId, target)
        setCalendar(withTracks(calendar, applyAssignment(calendar.tracks, assignment)))
        try {
          setCalendar(await creatorApi.order(calendarId, assignment))
        } catch (caught) {
          setCalendar(calendar)
          throw caught
        }
      }),
    [calendar, calendarId, run],
  )

  const shuffle = useCallback(
    () => run(async () => setCalendar(await creatorApi.shuffle(calendarId))),
    [calendarId, run],
  )

  return { calendar, setCalendar, error, setError, run, trackAdded, trackSaved, trackRemoved, move, shuffle }
}
