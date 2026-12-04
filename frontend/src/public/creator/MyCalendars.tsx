import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { api } from '../../shared/api'
import type { CalendarSummary } from '../../shared/types'
import { ChartIcon } from '../../shared/ui/icons'
import { Modal } from '../../shared/ui/Modal'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { InviteForm } from '../components/InviteForm'
import { errorText } from '../errorText'
import { forgetInvite, rememberedInvite } from '../inviteMemory'
import { Layout } from '../Layout'
import { useSession } from '../session'
import { creatorApi, formatRange } from './api'
import { OtherDevice } from './OtherDevice'
import { StatusMark } from './StatusMark'

export function MyCalendars() {
  const { t, i18n } = useTranslation()
  useDocumentTitle(t('my.title'))
  const navigate = useNavigate()
  const { session, refresh } = useSession()
  const [calendars, setCalendars] = useState<CalendarSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!session?.active) return
    const load = async () => {
      try {
        setCalendars(await creatorApi.list())
      } catch (caught) {
        setError(errorText(caught, t))
      }
    }
    void load()
  }, [session?.active, t])

  const [confirmForget, setConfirmForget] = useState(false)

  const forget = async () => {
    forgetInvite()
    await api('/session/logout', { method: 'POST' })
    navigate('/')
  }

  if (session && !session.active) {
    const remembered = rememberedInvite()
    return (
      <Layout>
        <section className="pt-16 sm:pt-24">
          <h1 className="type-title text-[clamp(2.5rem,9vw,4.5rem)]">{t('my.title')}</h1>
          {remembered ? (
            <div className="mt-6 max-w-xl">
              <p className="text-lg text-body">{t('my.signingBack')}</p>
              <div className="mt-10">
                <InviteForm initialCode={remembered} autoSubmit onJoined={refresh} />
              </div>
            </div>
          ) : (
            <>
              <p className="mt-6 max-w-xl text-lg text-body">{t('my.noSession')}</p>
              <Link to="/" className="btn-primary mt-10">
                {t('notFound.back')}
              </Link>
            </>
          )}
        </section>
      </Layout>
    )
  }

  return (
    <Layout wide>
      <div className="flex flex-wrap items-end justify-between gap-6 pt-10 sm:pt-16">
        <div>
          <h1 className="type-title text-[clamp(2.75rem,10vw,5rem)]">{t('my.title')}</h1>
          {session?.can_create && <p className="mt-4 text-body">{t('join.allowance', { count: session.uses_left })}</p>}
        </div>
        {session?.can_create && (
          <Link to="/new" className="btn-primary min-h-13 text-base">
            {t('join.create')}
          </Link>
        )}
      </div>
      {error && (
        <p className="mt-6 text-alert" role="alert">
          {error}
        </p>
      )}
      <ul className="mt-10 border-t border-rule">
        {calendars?.length === 0 && <li className="border-b border-rule py-10 text-lg text-mute">{t('my.empty')}</li>}
        {calendars?.map((calendar) => (
          <li key={calendar.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-rule py-6">
            <div className="min-w-0">
              <h2 className="truncate text-[clamp(1.5rem,5vw,2.1rem)] font-semibold tracking-[-0.03em]">{calendar.title}</h2>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-body">
                <StatusMark status={calendar.status} />
                <span className="text-faint" aria-hidden="true">
                  /
                </span>
                <span className="tabular-nums">{formatRange(calendar.start_date, calendar.day_count, i18n.language)}</span>
                <span className="text-faint" aria-hidden="true">
                  /
                </span>
                <span className="tabular-nums">{t('my.songs', { placed: calendar.placed_count, total: calendar.day_count })}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              {calendar.published_at !== null && (
                <Link to={`/studio/${calendar.id}/stats`} className="btn-ghost">
                  <ChartIcon size={16} />
                  {t('stats.button')}
                </Link>
              )}
              {calendar.status === 'published' && (
                <a className="btn-ghost" href={calendar.share_url}>
                  {t('my.view')}
                </a>
              )}
              <Link to={`/studio/${calendar.id}`} className="btn-primary min-w-24">
                {t('my.edit')}
              </Link>
            </div>
          </li>
        ))}
      </ul>
      {session?.has_invite && <OtherDevice />}
      <button type="button" onClick={() => setConfirmForget(true)} className="btn-danger mt-8">
        {t('my.forget')}
      </button>
      {confirmForget && (
        <Modal title={t('my.forgetTitle')} closeLabel={t('common.close')} onClose={() => setConfirmForget(false)}>
          <p className="leading-relaxed text-body">{t('my.forgetBody')}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={() => setConfirmForget(false)}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn-danger flex-1 sm:flex-none" onClick={() => void forget()}>
              {t('my.forget')}
            </button>
          </div>
        </Modal>
      )}
    </Layout>
  )
}
