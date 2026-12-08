import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarDetail, CalendarSummary } from '../../shared/types'
import { CopyIcon, SpinnerIcon } from '../../shared/ui/icons'
import { Modal } from '../../shared/ui/Modal'
import { errorText } from '../errorText'
import { creatorApi } from './api'

type Props = { calendar: CalendarSummary; usesLeft: number; onClose: () => void; onDone: (copy: CalendarDetail) => void }

/** Asks before copying a calendar, since the copy takes one of the invite's calendars. */
export function DuplicateDialog({ calendar, usesLeft, onClose, onDone }: Props) {
  const { t } = useTranslation()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const confirm = async () => {
    setBusy(true)
    setError(null)
    try {
      onDone(await creatorApi.duplicate(calendar.id))
    } catch (caught) {
      setError(errorText(caught, t))
      setBusy(false)
    }
  }

  return (
    <Modal title={t('my.duplicateTitle', { title: calendar.title })} closeLabel={t('common.close')} onClose={onClose}>
      <p className="leading-relaxed text-body">{t('my.duplicateBody')}</p>
      <p className="mt-3 leading-relaxed text-body">{t('my.duplicateCost', { count: Math.max(usesLeft - 1, 0) })}</p>
      {error && (
        <p className="mt-4 text-alert" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={onClose}>
          {t('common.cancel')}
        </button>
        <button type="button" className="btn-primary flex-1 sm:flex-none" disabled={busy} aria-busy={busy} onClick={() => void confirm()}>
          {busy ? <SpinnerIcon size={16} /> : <CopyIcon size={16} />}
          {t('my.duplicate')}
        </button>
      </div>
    </Modal>
  )
}
