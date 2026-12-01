import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router'
import type { CalendarDetail, Track } from '../../shared/types'
import { ShuffleIcon, TrashIcon } from '../../shared/ui/icons'
import { Layout } from '../Layout'
import { CalendarForm } from './CalendarForm'
import { DayBoard } from './DayBoard'
import { PasteBox } from './PasteBox'
import { PreviewPanel } from './PreviewPanel'
import { PublishDialog } from './PublishDialog'
import { TrackEditor } from './TrackEditor'
import { addDays, creatorApi } from './api'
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
  const { t } = useTranslation()
  const navigate = useNavigate()
  const studio = useStudio(calendarId)
  const { calendar, setCalendar, error, run } = studio
  const [editing, setEditing] = useState<Track | null>(null)
  const [publishedEditUrl, setPublishedEditUrl] = useState<string | null | undefined>(undefined)
  const [settingsOpen, setSettingsOpen] = useState(false)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const open = useMemo(() => (calendar ? openDays(calendar) : new Set<number>()), [calendar])

  if (!calendar) {
    return (
      <Layout>
        <p className={`mt-10 text-center ${error ? 'text-neon' : 'text-mute'}`}>{error ?? t('common.loading')}</p>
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
      <header className="mt-4 flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-widest text-mute">{t(`status.${calendar.status}`)}</p>
          <h1 className="truncate font-display text-2xl font-bold sm:text-3xl">{calendar.title}</h1>
          <p className="text-sm text-mute">
            {t('my.songs', { placed: calendar.placed_count, total: calendar.day_count })}
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {calendar.status === 'published' ? (
            <>
              <button type="button" className="btn-ghost" onClick={() => void unpublish()}>
                {t('studio.unpublish')}
              </button>
              <button type="button" className="btn-primary" onClick={() => setPublishedEditUrl(null)}>
                {t('studio.share')}
              </button>
            </>
          ) : (
            <button type="button" className="btn-primary" onClick={() => void publish()}>
              {t('studio.publish')}
            </button>
          )}
        </div>
      </header>
      {calendar.status === 'published' && open.size > 0 && (
        <p className="mt-4 rounded-xl border border-gold/30 bg-gold/10 p-3 text-sm text-gold">{t('studio.openWarning')}</p>
      )}
      {error && (
        <p className="mt-4 text-sm text-neon" role="alert">
          {error}
        </p>
      )}
      <div className="mt-6 grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <PasteBox calendarId={calendar.id} onAdded={studio.trackAdded} />
          <section>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="font-display font-semibold">{t('studio.board.title')}</h2>
              <button type="button" className="btn-ghost py-1.5" onClick={() => void studio.shuffle()} disabled={calendar.tracks.length < 2}>
                <ShuffleIcon size={16} />
                {t('studio.board.shuffle')}
              </button>
            </div>
            <p className="mb-3 text-xs text-mute">{t('studio.board.hint')}</p>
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
        <aside className="space-y-6">
          <PreviewPanel calendar={calendar} />
          <section className="glass rounded-3xl p-5">
            <button type="button" className="flex w-full items-center justify-between font-display font-semibold" onClick={() => setSettingsOpen((value) => !value)} aria-expanded={settingsOpen}>
              {t('studio.settings')}
              <span className="text-mute">{settingsOpen ? '-' : '+'}</span>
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
          <section className="rounded-3xl border border-neon/20 p-5">
            <h2 className="font-display text-sm font-semibold text-neon">{t('studio.danger')}</h2>
            <button
              type="button"
              className={`btn-ghost mt-3 w-full ${confirmDelete ? 'border-neon text-neon' : ''}`}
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
