import { useTranslation } from 'react-i18next'
import type { CalendarSummary } from '../../shared/types'

const DOTS: Record<CalendarSummary['status'], string> = {
  draft: 'border border-white/50',
  published: 'bg-white',
  disabled: 'bg-alert',
}

export function StatusMark({ status }: { status: CalendarSummary['status'] }) {
  const { t } = useTranslation()
  return (
    <span className={`inline-flex items-center gap-2 ${status === 'disabled' ? 'text-alert' : 'text-ink'}`}>
      <span className={`size-2 rounded-full ${DOTS[status]}`} aria-hidden="true" />
      {t(`status.${status}`)}
    </span>
  )
}
