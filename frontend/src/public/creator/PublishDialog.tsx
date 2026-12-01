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
      <div className="space-y-5">
        {missing > 0 && <p className="rounded-xl border border-gold/30 bg-gold/10 p-3 text-sm text-gold">{t('publish.missing', { count: missing })}</p>}
        <CopyField label={t('publish.shareLink')} value={calendar.share_url} />
        <div className="flex flex-wrap items-center gap-4">
          <img src={`/api/calendars/${calendar.id}/qr.svg`} alt={t('publish.qr')} className="size-36 rounded-xl bg-white p-1" />
          {canShare && (
            <button type="button" className="btn-mint" onClick={() => void share()}>
              <ShareIcon size={16} />
              {t('publish.share')}
            </button>
          )}
        </div>
        {editUrl ? (
          <div className="rounded-2xl border border-neon/40 bg-neon/10 p-4">
            <p className="text-sm font-semibold text-ink">{t('publish.saveEditLink')}</p>
            <p className="mt-1 text-xs text-ink/80">{t('publish.editLinkHint')}</p>
            <div className="mt-3">
              <CopyField label={t('publish.editLink')} value={editUrl} />
            </div>
          </div>
        ) : (
          <button type="button" className="text-sm text-mute underline hover:text-ink" onClick={() => void rotate()}>
            {t('publish.newEditLink')}
          </button>
        )}
        {error && <p className="text-sm text-neon">{error}</p>}
      </div>
    </Modal>
  )
}
