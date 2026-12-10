import type { TFunction } from 'i18next'
import type { CalendarSummary } from '../../shared/types'
import { formatRange } from './api'

type Shared = Pick<CalendarSummary, 'from_name' | 'start_date' | 'day_count' | 'share_url'>

/** The message a creator sends with the link: who made it, how long it runs, and where to open it. */
export function shareMessage(t: TFunction, calendar: Shared, language: string): string {
  return t('publish.shareMessage', {
    from: calendar.from_name,
    count: calendar.day_count,
    range: formatRange(calendar.start_date, calendar.day_count, language),
    url: calendar.share_url,
  })
}
