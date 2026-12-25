import { useTranslation } from 'react-i18next'
import type { CalendarSummary } from '../../shared/types'

const DOTS: Record<CalendarSummary['status'] | 'wrapped', string> = {
  draft: 'border border-white/50',
  published: 'bg-pine',
  wrapped: 'bg-gold',
  disabled: 'bg-alert',
}

/** `wrapped` is a published calendar whose last day has passed (see `isWrapped`). */
export function StatusMark({ status, wrapped = false }: { status: CalendarSummary['status']; wrapped?: boolean }) {
  const { t } = useTranslation()
  const shown = wrapped ? 'wrapped' : status
  return (
    <span className={`inline-flex items-center gap-2 ${status === 'disabled' ? 'text-alert' : 'text-ink'}`}>
      <span className={`size-2 rounded-full ${DOTS[shown]}`} aria-hidden="true" />
      {t(`status.${shown}`)}
    </span>
  )
}
