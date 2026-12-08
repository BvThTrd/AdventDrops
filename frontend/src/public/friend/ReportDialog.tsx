import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../shared/api'
import { Modal } from '../../shared/ui/Modal'
import { errorText } from '../errorText'

const REASONS = ['spam', 'abuse', 'copyright', 'other'] as const

export function ReportDialog({ slug, onClose }: { slug: string; onClose: () => void }) {
  const { t } = useTranslation()
  const [reason, setReason] = useState<(typeof REASONS)[number]>('abuse')
  const [details, setDetails] = useState('')
  const [sent, setSent] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    try {
      await api(`/c/${slug}/report`, { method: 'POST', json: { reason, details } })
      setSent(true)
    } catch (caught) {
      setError(errorText(caught, t))
    }
  }

  return (
    <Modal title={t('friend.report.title')} closeLabel={t('common.close')} onClose={onClose}>
      {sent ? (
        <p className="text-lg text-ink">{t('friend.report.thanks')}</p>
      ) : (
        <form onSubmit={(event) => void submit(event)} className="space-y-6">
          <fieldset>
            <legend className="text-sm text-mute">{t('friend.report.reason')}</legend>
            <div className="mt-2 border-t border-rule">
              {REASONS.map((item) => (
                <label
                  key={item}
                  className="flex min-h-12 cursor-pointer items-center gap-3 border-b border-rule text-[0.95rem] text-body has-[:checked]:text-ink"
                >
                  <input
                    type="radio"
                    name="reason"
                    checked={reason === item}
                    onChange={() => setReason(item)}
                    className="size-4 accent-white"
                  />
                  {t(`friend.report.reasons.${item}`)}
                </label>
              ))}
            </div>
          </fieldset>
          <label className="block text-sm text-mute">
            {t('friend.report.details')}
            <textarea
              className="field mt-1.5 min-h-24"
              maxLength={500}
              value={details}
              onChange={(event) => setDetails(event.target.value)}
            />
          </label>
          {error && (
            <p className="text-sm text-alert" role="alert">
              {error}
            </p>
          )}
          <button type="submit" className="btn-primary w-full">
            {t('friend.report.send')}
          </button>
        </form>
      )}
    </Modal>
  )
}
