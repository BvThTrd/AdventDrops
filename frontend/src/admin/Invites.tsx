import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CopyField } from '../shared/ui/CopyField'
import { Modal } from '../shared/ui/Modal'
import { adminApi, qrUrl, type AdminInvite, type InviteCode, type InviteStatus } from './api'

const DOTS: Record<InviteStatus, string> = {
  active: 'bg-pine',
  used_up: 'border border-white/50',
  expired: 'bg-caution',
  revoked: 'bg-alert',
}

function Row({ invite, onRevoke }: { invite: AdminInvite; onRevoke: (invite: AdminInvite) => void }) {
  const { t, i18n } = useTranslation()
  const [shown, setShown] = useState<InviteCode | null>(null)
  const [failed, setFailed] = useState(false)
  const open = shown !== null && invite.status !== 'revoked'
  const date = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
  const details = [
    `#${invite.id}`,
    invite.prefix,
    t('console.list.uses', { left: invite.uses_left, max: invite.max_uses }),
    t('console.list.calendars', { count: invite.calendars }),
    t('console.list.created', { date: date(invite.created_at) }),
    ...(invite.expires_at ? [t('console.list.expires', { date: date(invite.expires_at) })] : []),
  ]

  const toggle = async () => {
    setFailed(false)
    if (shown) {
      setShown(null)
      return
    }
    try {
      setShown(await adminApi.code(invite.id))
    } catch {
      setFailed(true)
    }
  }

  return (
    <li className="border-b border-rule py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="min-w-0 text-xl font-semibold tracking-[-0.02em] break-words text-ink">{invite.label}</h2>
        <span className={`inline-flex items-center gap-2 text-sm ${invite.status === 'revoked' ? 'text-alert' : 'text-ink'}`}>
          <span className={`size-2 rounded-full ${DOTS[invite.status]}`} aria-hidden="true" />
          {t(`console.list.status.${invite.status}`)}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-mute tabular-nums">{details.join(` ${String.fromCharCode(0xb7)} `)}</p>
      {invite.status !== 'revoked' && (
        <div className="mt-4 flex flex-wrap gap-2">
          <button type="button" className="btn-ghost" aria-expanded={open} onClick={() => void toggle()}>
            {open ? t('console.list.hide') : t('console.list.show')}
          </button>
          <button type="button" className="btn-danger" onClick={() => onRevoke(invite)}>
            {t('console.list.revoke')}
          </button>
        </div>
      )}
      {failed && (
        <p role="alert" className="mt-3 text-sm text-alert">
          {t('console.failed')}
        </p>
      )}
      {open && (
        <div className="mt-5 flex flex-wrap items-start gap-x-8 gap-y-5">
          <img src={qrUrl(invite.id)} alt={t('console.create.qr')} className="size-36 shrink-0 rounded-lg bg-white p-1.5" />
          <div className="min-w-0 flex-1 basis-64 space-y-4">
            <p className="text-lg font-semibold tracking-[0.06em] break-all text-ink tabular-nums">{shown.code}</p>
            <CopyField label={t('console.create.link')} value={shown.link} />
          </div>
        </div>
      )}
    </li>
  )
}

export function Invites({ invites, onChanged }: { invites: AdminInvite[]; onChanged: (invite: AdminInvite) => void }) {
  const { t } = useTranslation()
  const [revoking, setRevoking] = useState<AdminInvite | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  const ask = (invite: AdminInvite) => {
    setFailed(false)
    setRevoking(invite)
  }

  const revoke = async (invite: AdminInvite) => {
    setBusy(true)
    setFailed(false)
    try {
      onChanged(await adminApi.revoke(invite.id))
      setRevoking(null)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1 className="type-title text-3xl">{t('console.list.title')}</h1>
      <ul className="mt-5 border-t border-rule">
        {invites.length === 0 && <li className="border-b border-rule py-8 text-mute">{t('console.list.empty')}</li>}
        {invites.map((invite) => (
          <Row key={invite.id} invite={invite} onRevoke={ask} />
        ))}
      </ul>
      {revoking && (
        <Modal title={t('console.revoke.title', { label: revoking.label })} closeLabel={t('common.close')} onClose={() => setRevoking(null)}>
          <p className="leading-relaxed text-body">{t('console.revoke.body')}</p>
          {failed && (
            <p role="alert" className="mt-4 text-sm text-alert">
              {t('console.failed')}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={() => setRevoking(null)}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn-danger flex-1 sm:flex-none" disabled={busy} onClick={() => void revoke(revoking)}>
              {t('console.revoke.confirm')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
