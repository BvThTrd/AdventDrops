import { useEffect, useRef } from 'react'
import { api } from '../../shared/api'
import { browserTimezone } from '../creator/api'
import { loadCounted, saveCounted } from './storage'

const LAST_DAY = 31

/** Days opened in this browser that the server has not counted yet, in order. */
export function uncounted(opened: ReadonlySet<number>, counted: ReadonlySet<number>): number[] {
  return [...opened].filter((day) => day >= 1 && day <= LAST_DAY && !counted.has(day)).sort((left, right) => left - right)
}

/**
 * Tells the server once per browser that a day was opened, so the creator sees how often each song was opened.
 * Days opened before counting existed go out on the next visit. Only day numbers travel: no cookie, no identity.
 */
export function useOpenCounter(slug: string | undefined, opened: ReadonlySet<number>): void {
  const sending = useRef(new Set<number>())

  useEffect(() => {
    if (!slug) return
    const days = uncounted(opened, new Set([...loadCounted(slug), ...sending.current]))
    if (days.length === 0) return
    for (const day of days) sending.current.add(day)
    const send = async () => {
      try {
        await api<unknown>(`/c/${slug}/opens?tz=${encodeURIComponent(browserTimezone())}`, { method: 'POST', json: { days } })
        saveCounted(slug, new Set([...loadCounted(slug), ...days]))
      } catch {
        // Not counted this time: the next visit sends these days again.
      } finally {
        for (const day of days) sending.current.delete(day)
      }
    }
    void send()
  }, [slug, opened])
}
