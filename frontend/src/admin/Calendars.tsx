import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Modal } from '../shared/ui/Modal'
import { isWrapped } from '../shared/wrapped'
import { adminApi, type AdminCalendar, type AdminReport, type CalendarStatus } from './api'

const DOTS: Record<CalendarStatus | 'wrapped', string> = {
  published: 'bg-pine',
  wrapped: 'bg-gold',
  draft: 'border border-white/50',
  disabled: 'bg-alert',
}

function Reports({ calendar, onChanged }: { calendar: AdminCalendar; onChanged: (calendar: AdminCalendar) => void }) {
  const { t, i18n } = useTranslation()
  const [reports, setReports] = useState<AdminReport[] | null>(null)
  const [failed, setFailed] = useState(false)
  const date = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso))

  useEffect(() => {
    let cancelled = false
    adminApi
      .reports(calendar.id)
      .then((list) => {
        if (!cancelled) setReports(list)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [calendar.id])

  const close = async (report: AdminReport | null) => {
    setFailed(false)
    try {
      onChanged(report ? await adminApi.closeReport(report.id) : await adminApi.closeReports(calendar.id))
      setReports((current) => (report ? (current ?? []).filter((item) => item.id !== report.id) : []))
    } catch {
      setFailed(true)
    }
  }

  return (
    <div className="mt-3 rounded-lg border border-rule px-4 py-3">
      {reports === null && !failed && <p className="text-sm text-mute">{t('common.loading')}</p>}
      {failed && (
        <p role="alert" className="text-sm text-alert">
          {t('console.failed')}
        </p>
      )}
      {reports?.length === 0 && <p className="text-sm text-mute">{t('console.calendars.noReports')}</p>}
      <ul className="divide-y divide-rule">
        {reports?.map((report) => (
          <li key={report.id} className="flex flex-wrap items-start justify-between gap-x-4 gap-y-2 py-3 first:pt-0 last:pb-0">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-ink">
                {t(`console.calendars.reasons.${report.reason}`, { defaultValue: report.reason })}
                <span className="ml-2 font-normal text-mute tabular-nums">{date(report.created_at)}</span>
              </p>
              {report.details && <p className="mt-1 text-sm break-words text-body">{report.details}</p>}
            </div>
            <button type="button" className="btn-ghost shrink-0" onClick={() => void close(report)}>
              {t('console.calendars.handled')}
            </button>
          </li>
        ))}
      </ul>
      {reports && reports.length > 1 && (
        <button type="button" className="btn-quiet mt-3" onClick={() => void close(null)}>
          {t('console.calendars.handledAll')}
        </button>
      )}
    </div>
  )
}

function Row({
  calendar,
  onDisable,
  onEnable,
  onChanged,
  busy,
}: {
  calendar: AdminCalendar
  onDisable: (calendar: AdminCalendar) => void
  onEnable: (calendar: AdminCalendar) => void
  onChanged: (calendar: AdminCalendar) => void
  busy: boolean
}) {
  const { t, i18n } = useTranslation()
  const [reading, setReading] = useState(false)
  const date = (iso: string) => new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }).format(new Date(iso))
  const details = [
    `#${calendar.id}`,
    t('console.calendars.from', { name: calendar.from_name }),
    calendar.invite_label ? t('console.calendars.invite', { label: calendar.invite_label }) : t('console.calendars.noInvite'),
    t('console.calendars.songs', { count: calendar.track_count, days: calendar.day_count }),
    t('console.list.created', { date: date(calendar.created_at) }),
  ]
  return (
    <li className="border-b border-rule py-5">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-2">
        <h2 className="min-w-0 text-xl font-semibold tracking-[-0.02em] break-words text-ink">{calendar.title}</h2>
        <span className={`inline-flex items-center gap-2 text-sm ${calendar.status === 'disabled' ? 'text-alert' : 'text-ink'}`}>
          <span className={`size-2 rounded-full ${DOTS[isWrapped(calendar) ? 'wrapped' : calendar.status]}`} aria-hidden="true" />
          {t(`console.calendars.status.${isWrapped(calendar) ? 'wrapped' : calendar.status}`)}
        </span>
      </div>
      <p className="mt-1.5 text-sm text-mute tabular-nums">{details.join(` ${String.fromCharCode(0xb7)} `)}</p>
      {calendar.open_reports > 0 && (
        <p className="mt-1.5 flex flex-wrap items-center gap-x-3 text-sm">
          <span className="font-semibold text-caution">{t('console.calendars.reports', { count: calendar.open_reports })}</span>
          <button type="button" className="btn-quiet" aria-expanded={reading} onClick={() => setReading((value) => !value)}>
            {reading ? t('console.calendars.hideReports') : t('console.calendars.readReports')}
          </button>
        </p>
      )}
      {reading && calendar.open_reports > 0 && <Reports calendar={calendar} onChanged={onChanged} />}
      <div className="mt-4 flex flex-wrap gap-2">
        {calendar.status === 'published' && (
          <a className="btn-ghost" href={calendar.share_url} target="_blank" rel="noopener noreferrer">
            {t('console.calendars.open')}
          </a>
        )}
        {calendar.status === 'disabled' ? (
          <button type="button" className="btn-ghost" disabled={busy} onClick={() => onEnable(calendar)}>
            {t('console.calendars.enable')}
          </button>
        ) : (
          <button type="button" className="btn-danger" onClick={() => onDisable(calendar)}>
            {t('console.calendars.disable')}
          </button>
        )}
      </div>
    </li>
  )
}

export function Calendars() {
  const { t } = useTranslation()
  const [calendars, setCalendars] = useState<AdminCalendar[] | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [disabling, setDisabling] = useState<AdminCalendar | null>(null)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    adminApi
      .calendars()
      .then((list) => {
        if (!cancelled) setCalendars(list)
      })
      .catch(() => {
        if (!cancelled) setLoadFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const replace = (calendar: AdminCalendar) =>
    setCalendars((current) => (current ?? []).map((item) => (item.id === calendar.id ? calendar : item)))

  const change = async (action: 'disable' | 'enable', calendar: AdminCalendar) => {
    setBusy(true)
    setFailed(false)
    try {
      replace(await adminApi[action](calendar.id))
      setDisabling(null)
    } catch {
      setFailed(true)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section>
      <h1 className="type-title text-3xl">{t('console.calendars.title')}</h1>
      {loadFailed && (
        <p role="alert" className="mt-5 text-alert">
          {t('console.failed')}
        </p>
      )}
      {calendars === null && !loadFailed && <p className="mt-5 text-mute">{t('common.loading')}</p>}
      {failed && !disabling && (
        <p role="alert" className="mt-5 text-sm text-alert">
          {t('console.failed')}
        </p>
      )}
      {calendars && (
        <ul className="mt-5 border-t border-rule">
          {calendars.length === 0 && <li className="border-b border-rule py-8 text-mute">{t('console.calendars.empty')}</li>}
          {calendars.map((calendar) => (
            <Row
              key={calendar.id}
              calendar={calendar}
              busy={busy}
              onDisable={(item) => {
                setFailed(false)
                setDisabling(item)
              }}
              onEnable={(item) => void change('enable', item)}
              onChanged={replace}
            />
          ))}
        </ul>
      )}
      {disabling && (
        <Modal title={t('console.calendars.disableTitle', { title: disabling.title })} closeLabel={t('common.close')} onClose={() => setDisabling(null)}>
          <p className="leading-relaxed text-body">{t('console.calendars.disableBody')}</p>
          {failed && (
            <p role="alert" className="mt-4 text-sm text-alert">
              {t('console.failed')}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={() => setDisabling(null)}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn-danger flex-1 sm:flex-none" disabled={busy} onClick={() => void change('disable', disabling)}>
              {t('console.calendars.disableConfirm')}
            </button>
          </div>
        </Modal>
      )}
    </section>
  )
}
