import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarSummary } from '../../shared/types'
import { CopyField } from '../../shared/ui/CopyField'
import { ShareIcon } from '../../shared/ui/icons'
import { Modal } from '../../shared/ui/Modal'
import { errorText } from '../errorText'
import { creatorApi } from './api'

type Props = { calendar: CalendarSummary; editUrl: string | null; onClose: () => void }

export function PublishDialog({ calendar, editUrl: initialEditUrl, onClose }: Props) {
  const { t } = useTranslation()
  const [editUrl, setEditUrl] = useState(initialEditUrl)
  const [error, setError] = useState<string | null>(null)
  const missing = calendar.day_count - calendar.placed_count
  const canShare = typeof navigator.share === 'function'

  const share = async () => {
    try {
      await navigator.share({ title: calendar.title, text: t('publish.shareText', { from: calendar.from_name }), url: calendar.share_url })
    } catch {
      // Closing the share sheet rejects the promise; there is nothing to report.
    }
  }

  const rotate = async () => {
    try {
      setEditUrl((await creatorApi.rotateEditLink(calendar.id)).edit_url)
    } catch (caught) {
      setError(errorText(caught, t))
    }
  }

  return (
    <Modal title={t('publish.title')} closeLabel={t('common.close')} onClose={onClose}>
      <div className="space-y-6">
        {missing > 0 && <p className="text-sm text-caution">{t('publish.missing', { count: missing })}</p>}
        <CopyField label={t('publish.shareLink')} value={calendar.share_url} />
        <div className="flex flex-wrap items-center gap-5">
          <img src={`/api/calendars/${calendar.id}/qr.svg`} alt={t('publish.qr')} className="size-36 rounded-lg bg-white p-1.5" />
          {canShare && (
            <button type="button" className="btn-primary" onClick={() => void share()}>
              <ShareIcon size={16} />
              {t('publish.share')}
            </button>
          )}
        </div>
        {editUrl ? (
          <div className="rounded-xl border border-caution/45 p-4">
            <p className="font-semibold text-caution">{t('publish.saveEditLink')}</p>
            <p className="mt-1 text-sm text-body">{t('publish.editLinkHint')}</p>
            <div className="mt-4">
              <CopyField label={t('publish.editLink')} value={editUrl} />
            </div>
          </div>
        ) : (
          <button type="button" className="btn-quiet text-left" onClick={() => void rotate()}>
            {t('publish.newEditLink')}
          </button>
        )}
        {error && (
          <p className="text-sm text-alert" role="alert">
            {error}
          </p>
        )}
      </div>
    </Modal>
  )
}
