import { useCallback, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../shared/api'
import { browserTimezone } from '../creator/api'
import { errorText } from '../errorText'
import type { RatingProps } from './RatingFaces'
import { isScore, type SaveState, type Score } from './scores'

type ByDay<T> = Partial<Record<number, T>>

// Arrow keys walk a radio group one face at a time; only the face the friend stops on is sent.
const SAVE_DELAY_MS = 450

export function parseRatings(raw: Record<string, unknown>): ByDay<Score> {
  const ratings: ByDay<Score> = {}
  for (const [day, score] of Object.entries(raw)) {
    if (Number.isInteger(Number(day)) && isScore(score)) ratings[Number(day)] = score
  }
  return ratings
}

/** The friend's own scores for one calendar: loaded once, saved optimistically, rolled back on failure. */
export function useRatings(slug: string | undefined) {
  const { t } = useTranslation()
  const [ratings, setRatings] = useState<ByDay<Score>>({})
  const [states, setStates] = useState<ByDay<SaveState>>({})
  const [messages, setMessages] = useState<ByDay<string>>({})
  const [loadError, setLoadError] = useState<string | null>(null)
  const confirmed = useRef<ByDay<Score>>({})
  const timers = useRef(new Map<number, number>())

  useEffect(() => {
    if (!slug) return
    let cancelled = false
    const load = async () => {
      try {
        const data = await api<{ ratings: Record<string, unknown> }>(`/c/${slug}/ratings`)
        if (cancelled) return
        confirmed.current = parseRatings(data.ratings)
        setRatings(confirmed.current)
      } catch (caught) {
        if (!cancelled) setLoadError(t('rating.loadFailed', { reason: errorText(caught, t) }))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [slug, t])

  const rate = useCallback(
    (day: number, score: Score) => {
      if (!slug) return
      setRatings((current) => ({ ...current, [day]: score }))
      setStates((current) => ({ ...current, [day]: 'saving' }))
      setMessages((current) => ({ ...current, [day]: undefined }))
      window.clearTimeout(timers.current.get(day))
      const save = async () => {
        try {
          await api<unknown>(`/c/${slug}/ratings/${day}?tz=${encodeURIComponent(browserTimezone())}`, {
            method: 'PUT',
            json: { score },
          })
          confirmed.current = { ...confirmed.current, [day]: score }
          setStates((current) => ({ ...current, [day]: 'saved' }))
        } catch (caught) {
          setRatings((current) => ({ ...current, [day]: confirmed.current[day] }))
          setMessages((current) => ({ ...current, [day]: t('rating.failed', { reason: errorText(caught, t) }) }))
          setStates((current) => ({ ...current, [day]: 'failed' }))
        }
      }
      timers.current.set(day, window.setTimeout(() => void save(), SAVE_DELAY_MS))
    },
    [slug, t],
  )

  const ratingFor = useCallback(
    (day: number): RatingProps => ({
      value: ratings[day] ?? null,
      state: states[day] ?? 'idle',
      message: messages[day] ?? loadError,
      onRate: (score) => rate(day, score),
    }),
    [ratings, states, messages, loadError, rate],
  )

  return { ratings, ratingFor }
}
