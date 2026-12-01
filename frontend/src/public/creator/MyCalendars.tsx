import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router'
import { api } from '../../shared/api'
import { DOT } from '../../shared/platforms'
import type { CalendarSummary } from '../../shared/types'
import { errorText } from '../errorText'
import { Layout } from '../Layout'
import { useSession } from '../session'
import { addDays, creatorApi, formatDay } from './api'

const STATUS_STYLES: Record<CalendarSummary['status'], string> = {
  draft: 'border-white/15 text-mute',
  published: 'border-mint/40 text-mint',
  disabled: 'border-neon/40 text-neon',
}

export function MyCalendars() {
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const { session } = useSession()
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

  const forget = async () => {
    await api('/session/logout', { method: 'POST' })
    navigate('/')
  }

  if (session && !session.active) {
    return (
      <Layout>
        <section className="glass mt-8 rounded-3xl p-6 text-center">
          <p className="text-ink/85">{t('my.noSession')}</p>
          <Link to="/" className="btn-primary mt-6">
            {t('notFound.back')}
          </Link>
        </section>
      </Layout>
    )
  }

  return (
    <Layout>
      <div className="mt-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold">{t('my.title')}</h1>
          {session?.can_create && (
            <p className="mt-1 text-sm text-mute">{t('join.allowance', { count: session.uses_left })}</p>
          )}
        </div>
        {session?.can_create && (
          <Link to="/new" className="btn-primary">
            {t('join.create')}
          </Link>
        )}
      </div>
      {error && <p className="mt-6 text-neon">{error}</p>}
      <ul className="mt-6 space-y-3">
        {calendars?.length === 0 && <li className="glass rounded-2xl p-6 text-mute">{t('my.empty')}</li>}
        {calendars?.map((calendar) => (
          <li key={calendar.id} className="glass flex flex-wrap items-center justify-between gap-4 rounded-2xl p-5">
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h2 className="truncate font-display font-semibold">{calendar.title}</h2>
                <span className={`rounded-full border px-2 py-0.5 text-xs ${STATUS_STYLES[calendar.status]}`}>
                  {t(`status.${calendar.status}`)}
                </span>
              </div>
              <p className="mt-1 text-sm text-mute">
                {formatDay(calendar.start_date, i18n.language)} -{' '}
                {formatDay(addDays(calendar.start_date, calendar.day_count - 1), i18n.language)} {DOT}{' '}
                {t('my.songs', { placed: calendar.placed_count, total: calendar.day_count })}
              </p>
            </div>
            <div className="flex gap-2">
              {calendar.status === 'published' && (
                <a className="btn-ghost" href={calendar.share_url}>
                  {t('my.view')}
                </a>
              )}
              <Link to={`/studio/${calendar.id}`} className="btn-ghost">
                {t('my.edit')}
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <button type="button" onClick={() => void forget()} className="mt-10 text-sm text-mute underline hover:text-ink">
        {t('my.forget')}
      </button>
    </Layout>
  )
}
