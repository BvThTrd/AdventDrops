import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../shared/api'
import { CopyField } from '../shared/ui/CopyField'
import { adminApi, qrUrl, type AdminInvite } from './api'

type Created = { invite: AdminInvite; code: string; link: string }

export function NewInvite({ onCreated }: { onCreated: (invite: AdminInvite) => void }) {
  const { t } = useTranslation()
  const [label, setLabel] = useState('')
  const [uses, setUses] = useState('1')
  const [prefix, setPrefix] = useState('NOEL')
  const [expires, setExpires] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [created, setCreated] = useState<Created | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      const result = await adminApi.create({ label: label.trim(), uses: Number(uses), prefix: prefix.trim().toUpperCase(), expires: expires || null })
      setCreated(result)
      onCreated(result.invite)
    } catch (caught) {
      setError(caught instanceof ApiError && caught.status === 422 ? t('console.create.invalid') : t('console.signIn.generic'))
    } finally {
      setWorking(false)
    }
  }

  if (created) {
    return (
      <section className="rounded-2xl border border-rule bg-panel p-5 sm:p-7">
        <h2 className="type-title text-2xl">{t('console.create.done', { label: created.invite.label })}</h2>
        <p className="mt-3 leading-relaxed text-body">{t('console.create.send', { label: created.invite.label })}</p>
        <p className="mt-5 text-sm text-mute">{t('console.create.code')}</p>
        <p className="mt-1 text-base font-semibold tracking-[0.04em] break-all text-ink tabular-nums">{created.code}</p>
        <div className="mt-5">
          <CopyField label={t('console.create.link')} value={created.link} />
        </div>
        <img src={qrUrl(created.invite.id)} alt={t('console.create.qr')} className="mt-5 size-40 rounded-lg bg-white p-1.5" />
        <button
          type="button"
          className="btn-ghost mt-6 w-full"
          onClick={() => {
            setCreated(null)
            setLabel('')
            setUses('1')
            setExpires('')
          }}
        >
          {t('console.create.another')}
        </button>
      </section>
    )
  }

  return (
    <section className="rounded-2xl border border-rule bg-panel p-5 sm:p-7">
      <h2 className="type-title text-2xl">{t('console.create.title')}</h2>
      <form onSubmit={(event) => void submit(event)} className="mt-6 space-y-5" noValidate>
        <label className="block">
          <span className="text-sm text-mute">{t('console.create.label')}</span>
          <input className="field mt-2" maxLength={80} value={label} onChange={(event) => setLabel(event.target.value)} />
          <span className="mt-1.5 block text-xs text-faint">{t('console.create.labelHint')}</span>
        </label>
        <div className="grid grid-cols-2 gap-4">
          <label className="block">
            <span className="text-sm text-mute">{t('console.create.uses')}</span>
            <input type="number" min={1} max={1000} className="field mt-2 tabular-nums" value={uses} onChange={(event) => setUses(event.target.value)} />
          </label>
          <label className="block">
            <span className="text-sm text-mute">{t('console.create.prefix')}</span>
            <input className="field mt-2 uppercase" maxLength={10} value={prefix} onChange={(event) => setPrefix(event.target.value)} />
          </label>
        </div>
        <label className="block">
          <span className="text-sm text-mute">{t('console.create.expires')}</span>
          <input type="date" className="field mt-2" value={expires} onChange={(event) => setExpires(event.target.value)} />
        </label>
        <p role="alert" className="min-h-5 text-sm text-alert empty:hidden">
          {error}
        </p>
        <button type="submit" className="btn-primary min-h-13 w-full text-base" disabled={working || label.trim().length === 0}>
          {working ? t('console.create.working') : t('console.create.submit')}
        </button>
      </form>
    </section>
  )
}
