import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useParams } from 'react-router'
import type { CalendarDetail, Track } from '../../shared/types'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { ChartIcon, ShuffleIcon, TrashIcon } from '../../shared/ui/icons'
import { Layout } from '../Layout'
import { CalendarForm } from './CalendarForm'
import { DayBoard } from './DayBoard'
import { PasteBox } from './PasteBox'
import { PreviewPanel } from './PreviewPanel'
import { PublishDialog } from './PublishDialog'
import { StatusMark } from './StatusMark'
import { TrackEditor } from './TrackEditor'
import { addDays, creatorApi, formatRange } from './api'
import { useStudio } from './useStudio'

function openDays(calendar: CalendarDetail): Set<number> {
  if (calendar.status !== 'published') return new Set()
  const today = new Date().toLocaleDateString('en-CA')
  const days = Array.from({ length: calendar.day_count }, (_, index) => index + 1)
  return new Set(days.filter((day) => addDays(calendar.start_date, day - 1) <= today))
}

export function Studio() {
  const { id } = useParams()
  const calendarId = Number(id)
  const { t, i18n } = useTranslation()
  const navigate = useNavigate()
  const studio = useStudio(calendarId)
  const { calendar, setCalendar, error, run } = studio
  useDocumentTitle(t('titles.studio'), calendar?.title ?? null)
  const [editing, setEditing] = useState<Track | null>(null)
  const [publishedEditUrl, setPublishedEditUrl] = useState<string | null | undefined>(undefined)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const open = useMemo(() => (calendar ? openDays(calendar) : new Set<number>()), [calendar])

  if (!calendar) {
    return (
      <Layout>
        <p className={`pt-24 text-lg ${error ? 'text-alert' : 'text-mute'}`} role={error ? 'alert' : 'status'}>
          {error ?? t('common.loading')}
        </p>
        {error && (
          <Link to="/my" className="btn-ghost mt-8">
            {t('nav.myCalendars')}
          </Link>
        )}
      </Layout>
    )
  }

  const publish = () =>
    run(async () => {
      const result = await creatorApi.publish(calendar.id)
      setCalendar({ ...calendar, ...result.calendar })
      setPublishedEditUrl(result.edit_url)
    })

  const unpublish = () =>
    run(async () => setCalendar({ ...calendar, ...(await creatorApi.unpublish(calendar.id)) }))

  const remove = () =>
    run(async () => {
      await creatorApi.remove(calendar.id)
      navigate('/my', { replace: true })
    })

  return (
    <Layout wide>
      <header className="pt-8 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
          <div className="min-w-0">
            <h1 className="type-title text-[clamp(2.5rem,8vw,4.75rem)] break-words">{calendar.title}</h1>
            <p className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-body">
              <StatusMark status={calendar.status} />
              <span className="text-faint" aria-hidden="true">
                /
              </span>
              <span className="tabular-nums">{t('my.songs', { placed: calendar.placed_count, total: calendar.day_count })}</span>
              <span className="text-faint" aria-hidden="true">
                /
              </span>
              <span className="tabular-nums">{formatRange(calendar.start_date, calendar.day_count, i18n.language)}</span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {calendar.published_at !== null && (
              <Link to={`/studio/${calendar.id}/stats`} className="btn-ghost">
                <ChartIcon size={16} />
                {t('stats.button')}
              </Link>
            )}
            {calendar.status === 'published' ? (
              <>
                <button type="button" className="btn-ghost" onClick={() => void unpublish()}>
                  {t('studio.unpublish')}
                </button>
                <button type="button" className="btn-primary min-w-28" onClick={() => setPublishedEditUrl(null)}>
                  {t('studio.share')}
                </button>
              </>
            ) : (
              <button type="button" className="btn-gold min-w-32" onClick={() => void publish()}>
                {t('studio.publish')}
              </button>
            )}
          </div>
        </div>
        {calendar.status === 'draft' && <p className="mt-4 max-w-2xl text-sm text-mute">{t('studio.draftHint')}</p>}
        {calendar.status === 'published' && calendar.placed_count < calendar.day_count && (
          <p className="mt-4 max-w-2xl text-sm text-mute">{t('studio.missingHint', { count: calendar.day_count - calendar.placed_count })}</p>
        )}
        {calendar.status === 'published' && open.size > 0 && (
          <p className="mt-6 max-w-2xl text-sm text-caution">{t('studio.openWarning')}</p>
        )}
        {error && (
          <p className="mt-4 text-sm text-alert" role="alert">
            {error}
          </p>
        )}
      </header>
      <div className="mt-10 grid grid-cols-1 gap-14 border-t border-rule pt-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-0">
        <div className="space-y-14 lg:pr-10">
          <PasteBox calendarId={calendar.id} onAdded={studio.trackAdded} />
          <section>
            <div className="flex items-end justify-between gap-3">
              <h2 className="text-xl font-semibold tracking-[-0.02em]">{t('studio.board.title')}</h2>
              <button type="button" className="btn-ghost" onClick={() => void studio.shuffle()} disabled={calendar.tracks.length < 2}>
                <ShuffleIcon size={16} />
                {t('studio.board.shuffle')}
              </button>
            </div>
            <p className="mt-1 mb-4 text-sm text-mute">{t('studio.board.hint')}</p>
            <DayBoard
              tracks={calendar.tracks}
              dayCount={calendar.day_count}
              startDate={calendar.start_date}
              openDays={open}
              onMove={(trackId, target) => void studio.move(trackId, target)}
              onOpen={setEditing}
            />
          </section>
        </div>
        <aside className="space-y-10 lg:border-l lg:border-rule lg:pl-10">
          <PreviewPanel calendar={calendar} />
          <section className="border-t border-rule pt-2">
            <button
              type="button"
              className="flex min-h-12 w-full items-center justify-between text-left text-lg font-semibold tracking-[-0.02em] text-ink"
              onClick={() => setSettingsOpen((value) => !value)}
              aria-expanded={settingsOpen}
            >
              {t('studio.settings')}
              <span className="text-2xl font-light text-mute" aria-hidden="true">
                {settingsOpen ? '-' : '+'}
              </span>
            </button>
            {settingsOpen && (
              <div className="mt-4">
                <CalendarForm
                  initial={calendar}
                  submitLabel={t('common.save')}
                  busy={false}
                  error={null}
                  onSubmit={(values) =>
                    void run(async () => {
                      setCalendar(await creatorApi.update(calendar.id, values))
                      setSettingsOpen(false)
                    })
                  }
                />
              </div>
            )}
          </section>
          <section className="border-t border-rule pt-5">
            <h2 className="font-semibold text-alert">{t('studio.danger')}</h2>
            <button
              type="button"
              className={`mt-3 w-full ${confirmDelete ? 'btn-danger' : 'btn-ghost'}`}
              onClick={() => (confirmDelete ? void remove() : setConfirmDelete(true))}
            >
              <TrashIcon size={16} />
              {confirmDelete ? t('studio.confirmDeleteCalendar') : t('studio.deleteCalendar')}
            </button>
          </section>
        </aside>
      </div>
      {editing && (
        <TrackEditor
          calendarId={calendar.id}
          track={editing}
          dayCount={calendar.day_count}
          onClose={() => setEditing(null)}
          onSaved={studio.trackSaved}
          onDelete={(trackId) => void studio.trackRemoved(trackId)}
          onMove={(trackId, target) => void studio.move(trackId, target)}
        />
      )}
      {publishedEditUrl !== undefined && (
        <PublishDialog calendar={calendar} editUrl={publishedEditUrl} onClose={() => setPublishedEditUrl(undefined)} />
      )}
    </Layout>
  )
}
