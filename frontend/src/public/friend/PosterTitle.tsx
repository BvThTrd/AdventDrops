import { useTranslation } from 'react-i18next'
import type { FriendCalendar } from '../../shared/types'
import { formatRange } from '../creator/api'

export function PosterTitle({ calendar }: { calendar: Pick<FriendCalendar, 'title' | 'from_name' | 'start_date' | 'day_count'> }) {
  const { t, i18n } = useTranslation()
  return (
    <>
      <h1 className="type-title text-[clamp(2.75rem,11.5vw,6rem)] break-words">{calendar.title}</h1>
      <p className="text-halo mt-5 flex flex-wrap gap-x-3 gap-y-1 text-lg text-body">
        <span>{t('friend.presentedBy', { name: calendar.from_name })}</span>
        <span className="text-faint" aria-hidden="true">
          /
        </span>
        <span className="tabular-nums">{formatRange(calendar.start_date, calendar.day_count, i18n.language)}</span>
      </p>
    </>
  )
}
