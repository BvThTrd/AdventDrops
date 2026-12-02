import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { api } from '../../shared/api'
import { CopyField } from '../../shared/ui/CopyField'
import { errorText } from '../errorText'
import { rememberInvite } from '../inviteMemory'

type MyInvite = { code: string; link: string }

/** Signs the same person in on a phone or another browser: their calendars follow the invite. */
export function OtherDevice() {
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  const [invite, setInvite] = useState<MyInvite | null>(null)
  const [error, setError] = useState<string | null>(null)

  const toggle = async () => {
    const next = !open
    setOpen(next)
    if (!next || invite) return
    try {
      const loaded = await api<MyInvite>('/my/invite')
      rememberInvite(loaded.code)
      setInvite(loaded)
    } catch (caught) {
      setError(errorText(caught, t))
    }
  }

  return (
    <section className="mt-12 border-t border-rule pt-2">
      <h2>
        <button
          type="button"
          aria-expanded={open}
          onClick={() => void toggle()}
          className="flex min-h-12 w-full items-center justify-between gap-4 text-left text-lg font-semibold tracking-[-0.02em] text-ink"
        >
          {t('my.device.title')}
          <span className="text-2xl font-light text-mute" aria-hidden="true">
            {open ? '-' : '+'}
          </span>
        </button>
      </h2>
      {open && (
        <div className="mt-3 flex flex-wrap items-start gap-x-8 gap-y-6 pb-2">
          {invite && <img src="/api/my/invite/qr.svg" alt={t('my.device.qr')} className="size-40 shrink-0 rounded-lg bg-white p-1.5" />}
          <div className="min-w-0 flex-1 basis-72 space-y-4">
            <p className="max-w-xl leading-relaxed text-body">{t('my.device.hint')}</p>
            {invite && (
              <>
                <CopyField label={t('my.device.link')} value={invite.link} />
                <p className="text-sm text-mute">
                  {t('my.device.code')} <span className="font-semibold tracking-[0.06em] text-ink tabular-nums">{invite.code}</span>
                </p>
              </>
            )}
            <p className="max-w-xl text-sm text-mute">{t('my.device.private')}</p>
            {error && (
              <p className="text-sm text-alert" role="alert">
                {error}
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  )
}
