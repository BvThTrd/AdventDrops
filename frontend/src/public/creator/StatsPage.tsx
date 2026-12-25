import { useEffect, useId, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useParams } from 'react-router'
import type { CalendarDetail, CalendarStats, ScoreStats, Track } from '../../shared/types'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { ShareIcon } from '../../shared/ui/icons'
import { Segmented } from '../../shared/ui/Segmented'
import { errorText } from '../errorText'
import { RatingFace } from '../friend/RatingFaces'
import { SCORES } from '../friend/scores'
import { Layout } from '../Layout'
import { addDays, creatorApi, formatRange } from './api'
import { PublishDialog } from './PublishDialog'
import { StatusMark } from './StatusMark'
import { averagesByDay, countScale, dayTicks, faceFor, formatAverage, opensByDay, recapHighlights, songRows, type SongOrder } from './stats'

const pad = (day: number) => String(day).padStart(2, '0')
const sectionClass = 'mt-12 border-t border-rule pt-6'
const headingClass = 'text-xl font-semibold tracking-[-0.02em] text-ink'
const heroClass = 'type-title text-[clamp(4.5rem,13vw,6rem)] leading-none'

/** A section with nothing in it yet says so plainly, then what will fill it. */
function Empty({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="mt-6 max-w-xl">
      <p className="type-title text-[clamp(1.75rem,5vw,2.5rem)] leading-tight text-ink">{title}</p>
      <p className="mt-3 text-sm leading-relaxed text-mute">{children}</p>
    </div>
  )
}

type AxisMark = { at: number; mark: ReactNode }

type DayBarsProps = {
  title: string
  label: string
  dayCount: number
  /** The height of each charted day's column, from 0 to 1. */
  heights: Map<number, number>
  axis: AxisMark[]
  readout: (day: number) => ReactNode
  spoken: (day: number) => string
}

/** The running order as columns, one per day; pointing at a day, or arrowing to it, reads it out. */
function DayBars({ title, label, dayCount, heights, axis, readout, spoken }: DayBarsProps) {
  const { t } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const days = Array.from({ length: dayCount }, (_, index) => index + 1)
  const charted = days.filter((day) => heights.has(day))
  const ticks = dayTicks(dayCount)
  const columns = { gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))` }
  const shown = active !== null && heights.has(active) ? active : null

  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = active === null ? -1 : charted.indexOf(active)
    const moves: Record<string, number | undefined> = {
      ArrowRight: charted[Math.min(index + 1, charted.length - 1)],
      ArrowLeft: charted[Math.max(index - 1, 0)],
      Home: charted[0],
      End: charted[charted.length - 1],
    }
    if (!(event.key in moves)) return
    event.preventDefault()
    setActive(moves[event.key] ?? null)
  }

  return (
    <figure className="min-w-0">
      <figcaption className="flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="type-meta">{title}</span>
        {shown !== null ? (
          <span className="flex min-w-0 items-center gap-2 text-sm" aria-hidden="true">
            {readout(shown)}
          </span>
        ) : (
          charted.length > 0 && <span className="text-xs text-faint">{t('stats.chartHint')}</span>
        )}
      </figcaption>
      <div className="mt-5 grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3">
        <div className="relative h-48" aria-hidden="true">
          {axis.map(({ at, mark }) => (
            <span key={at} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - at * 100}%` }}>
              {mark}
            </span>
          ))}
        </div>
        <div
          className="relative h-48 rounded-sm border-b border-rule-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          role="group"
          aria-label={label}
          tabIndex={charted.length > 0 ? 0 : -1}
          onKeyDown={step}
          onFocus={() => setActive((current) => current ?? charted[0] ?? null)}
          onBlur={() => setActive(null)}
          // A finger leaves the chart as soon as it lifts: a tapped day stays read out until another
          // day is tapped or the chart loses focus. Only a mouse clears it by moving away.
          onPointerLeave={(event) => {
            if (event.pointerType === 'mouse') setActive(null)
          }}
        >
          {axis
            .filter(({ at }) => at > 0)
            .map(({ at }) => (
              <span key={at} className="absolute inset-x-0 border-t border-rule" style={{ bottom: `${at * 100}%` }} aria-hidden="true" />
            ))}
          <div className="absolute inset-0 grid" style={columns} aria-hidden="true">
            {days.map((day) => {
              const height = heights.get(day)
              return (
                <div key={day} className="relative h-full" onPointerEnter={() => setActive(height === undefined ? null : day)} onPointerDown={() => setActive(height === undefined ? null : day)}>
                  {height !== undefined && (
                    <span
                      className={`absolute bottom-0 left-1/2 w-[min(0.75rem,50%)] -translate-x-1/2 rounded-t-[4px] transition-colors duration-150 ${
                        active === day ? 'bg-white' : active === null ? 'bg-white/80' : 'bg-white/25'
                      }`}
                      style={{ height: `${height * 100}%` }}
                    />
                  )}
                </div>
              )
            })}
          </div>
        </div>
        <span aria-hidden="true" />
        <div className="mt-2 grid text-[0.68rem] font-semibold text-mute tabular-nums" style={columns} aria-hidden="true">
          {days.map((day) => (
            <span key={day} className="text-center">
              {ticks.has(day) ? pad(day) : ''}
            </span>
          ))}
        </div>
      </div>
      <p className="sr-only" aria-live="polite">
        {shown !== null ? spoken(shown) : ''}
      </p>
    </figure>
  )
}

type SectionProps = { calendar: CalendarDetail; stats: CalendarStats; trackOn: Map<number, Track> }

/** How often friends opened each day: the total as the hero figure, then each day as a column. */
function OpensSection({ calendar, stats, trackOn }: SectionProps) {
  const { t } = useTranslation()
  const headingId = useId()
  const byDay = useMemo(() => opensByDay(calendar.tracks, stats), [calendar.tracks, stats])
  const scale = countScale(Math.max(0, ...byDay.values()))
  const opensOn = (day: number) => t('stats.opens.count', { count: byDay.get(day) ?? 0 })

  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <h2 id={headingId} className={headingClass}>
        {t('stats.opens.title')}
      </h2>
      {stats.opens === 0 ? (
        <Empty title={t('stats.opens.emptyTitle')}>{t('stats.opens.empty')}</Empty>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <p className="flex items-end gap-3">
              <span className={heroClass}>{stats.opens}</span>{' '}
              <span className="pb-1.5 text-xl text-mute">{t('stats.opens.unit', { count: stats.opens })}</span>
            </p>
            <p className="mt-4 text-body">{t('stats.opens.days', { count: byDay.size })}</p>
            <p className="mt-2 max-w-sm text-sm leading-relaxed text-mute">{t('stats.opens.how')}</p>
          </div>
          <DayBars
            title={t('stats.opens.perDay')}
            label={t('stats.opens.chartLabel')}
            dayCount={calendar.day_count}
            heights={new Map([...byDay].map(([day, opens]) => [day, opens / scale.top]))}
            axis={scale.ticks.map((tick) => ({
              at: tick / scale.top,
              mark: <span className="block text-[0.68rem] leading-none font-semibold text-mute tabular-nums">{tick}</span>,
            }))}
            readout={(day) => (
              <>
                <span className="font-semibold text-ink">{t('studio.board.day', { day })}</span>
                <span className="font-semibold text-ink tabular-nums">{opensOn(day)}</span>
                <span className="hidden max-w-[11rem] truncate text-mute sm:inline">{trackOn.get(day)?.artist}</span>
              </>
            )}
            spoken={(day) => t('stats.opens.dayDetail', { day, artist: trackOn.get(day)?.artist ?? '', opens: opensOn(day) })}
          />
        </div>
      )}
    </section>
  )
}

function Distribution({ stats }: { stats: ScoreStats }) {
  const { t } = useTranslation()
  return (
    <div className="mt-9">
      <h3 className="type-meta">{t('stats.ratings.distribution')}</h3>
      <ul className="mt-3 space-y-1.5">
        {[...SCORES].reverse().map((score) => {
          const votes = stats.distribution[score - 1] ?? 0
          const share = stats.count > 0 ? votes / stats.count : 0
          return (
            <li key={score} className="grid grid-cols-[2rem_minmax(0,1fr)_2.5rem] items-center gap-3">
              <RatingFace score={score} className="size-8 text-body" />
              <span className="h-2 rounded-full bg-white/10" aria-hidden="true">
                <span className="block h-full rounded-full bg-white" style={{ width: `${share * 100}%` }} />
              </span>
              <span className="text-right text-sm text-body tabular-nums" aria-hidden="true">
                {votes}
              </span>
              <span className="sr-only">
                {t('stats.ratings.share', { label: t(`rating.labels.${score}`), count: votes, percent: Math.round(share * 100) })}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

/** What friends thought: the overall score as its face, how votes split, then each day's average as a column. */
function RatingsSection({ calendar, stats, trackOn }: SectionProps) {
  const { t, i18n } = useTranslation()
  const headingId = useId()
  const byDay = useMemo(() => averagesByDay(calendar.tracks, stats), [calendar.tracks, stats])
  const { overall } = stats
  const votes = (count: number) => t('stats.ratings.votes', { count })

  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <h2 id={headingId} className={headingClass}>
        {t('stats.ratings.title')}
      </h2>
      {overall.count === 0 || overall.average === null ? (
        <Empty title={t('stats.ratings.emptyTitle')}>{t('stats.ratings.empty')}</Empty>
      ) : (
        <div className="mt-6 grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <div>
            <p className="flex items-center gap-4">
              <RatingFace score={faceFor(overall.average)} on live className="size-16 shrink-0 text-ink" />
              <span className={heroClass}>{formatAverage(overall.average, i18n.language)}</span>{' '}
              <span className="self-end pb-1.5 text-xl text-mute">/ 5</span>
            </p>
            <p className="mt-4 text-body">
              {t('stats.ratings.byFriends', { ratings: votes(overall.count), friends: t('stats.ratings.friends', { count: stats.listeners }) })}
            </p>
            <Distribution stats={overall} />
          </div>
          <DayBars
            title={t('stats.ratings.perDay')}
            label={t('stats.ratings.chartLabel')}
            dayCount={calendar.day_count}
            heights={new Map([...byDay].flatMap(([day, entry]) => (entry.average === null ? [] : [[day, entry.average / SCORES.length] as const])))}
            axis={SCORES.map((score) => ({ at: score / SCORES.length, mark: <RatingFace score={score} className="face-tick size-6 text-mute" /> }))}
            readout={(day) => {
              const entry = byDay.get(day)
              if (!entry || entry.average === null) return null
              return (
                <>
                  <span className="font-semibold text-ink">{t('studio.board.day', { day })}</span>
                  <RatingFace score={faceFor(entry.average)} on className="size-5 shrink-0" />
                  <span className="font-semibold text-ink tabular-nums">{formatAverage(entry.average, i18n.language)}</span>
                  <span className="text-mute">{votes(entry.count)}</span>
                  <span className="hidden max-w-[11rem] truncate text-mute sm:inline">{trackOn.get(day)?.artist}</span>
                </>
              )
            }}
            spoken={(day) => {
              const entry = byDay.get(day)
              return t('stats.ratings.dayDetail', {
                day,
                artist: trackOn.get(day)?.artist ?? '',
                average: entry?.average == null ? '' : formatAverage(entry.average, i18n.language),
                votes: votes(entry?.count ?? 0),
              })
            }}
          />
        </div>
      )}
    </section>
  )
}

/** Once the last day has arrived: the best songs and the busiest day, in a few lines. */
function FinalTally({ calendar, stats }: { calendar: CalendarDetail; stats: CalendarStats }) {
  const { t, i18n } = useTranslation()
  const listId = useId()
  const [bestOpen, setBestOpen] = useState(false)
  const { podium, busiest } = recapHighlights(calendar.tracks, stats)
  if (podium.length === 0 && busiest === null) return null
  return (
    <section className="mt-8 border-t border-rule pt-6" aria-labelledby="final-tally">
      <h2 id="final-tally" className="type-title text-[clamp(1.5rem,4.5vw,2rem)] text-gold">
        {t('stats.recap.title')}
      </h2>
      <p className="mt-2 text-mute tabular-nums">{t('stats.recap.opens', { count: stats.opens })}</p>
      {busiest && (
        <p className="mt-2 text-body">
          {t('stats.recap.busiest', { day: busiest.track.day, title: busiest.track.title, artist: busiest.track.artist, count: busiest.opens })}
        </p>
      )}
      {podium.length > 0 && (
        <button type="button" className="btn-quiet mt-2" aria-expanded={bestOpen} aria-controls={listId} onClick={() => setBestOpen((value) => !value)}>
          {bestOpen ? t('stats.recap.hideBest') : t('stats.recap.showBest', { count: podium.length })}
        </button>
      )}
      <div id={listId}>
        {bestOpen && podium.length > 0 && (
          <>
            <h3 className="type-meta mt-4">{t('stats.recap.best')}</h3>
            <ol className="mt-2 border-t border-rule">
              {podium.map(({ track, stats: entry }, index) => (
                <li key={track.id} className="flex items-center gap-3 border-b border-rule py-3">
                  <span className="w-6 shrink-0 text-sm font-semibold text-mute tabular-nums">{index + 1}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold tracking-[-0.01em] text-ink">{track.title}</span>
                    <span className="block truncate text-sm text-mute">{track.artist}</span>
                  </span>
                  {entry?.average != null && (
                    <span className="flex shrink-0 items-center gap-2">
                      <RatingFace score={faceFor(entry.average)} on className="size-7" />
                      <span className="text-lg font-semibold text-ink tabular-nums">{formatAverage(entry.average, i18n.language)}</span>
                      <span className="hidden text-sm text-mute sm:inline">{t('stats.ratings.votes', { count: entry.count })}</span>
                    </span>
                  )}
                </li>
              ))}
            </ol>
          </>
        )}
      </div>
    </section>
  )
}

/** The table twin of both charts, one row per song, in running order or by opens or score. */
function SongTable({ calendar, stats }: { calendar: CalendarDetail; stats: CalendarStats }) {
  const { t, i18n } = useTranslation()
  const headingId = useId()
  const [order, setOrder] = useState<SongOrder>('order')
  const rows = songRows(calendar.tracks, stats, order)
  const today = new Date().toLocaleDateString('en-CA')
  const arrived = (day: number | null) => day !== null && addDays(calendar.start_date, day - 1) <= today
  const notYet = (
    <>
      <span aria-hidden="true">-</span>
      <span className="sr-only">{t('stats.songs.notRated')}</span>
    </>
  )

  return (
    <section className={sectionClass} aria-labelledby={headingId}>
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h2 id={headingId} className={headingClass}>
          {t('stats.songs.title')}
        </h2>
        <div className="w-full sm:w-[25rem]">
          <Segmented name="stats-order" options={['order', 'opened', 'best'] as const} value={order} label={(option) => t(`stats.songs.sort.${option}`)} onChange={setOrder} />
        </div>
      </div>
      {stats.overall.count === 0 && (
        <p className="mt-4 max-w-xl border-l-2 border-rule-strong pl-3 text-sm leading-relaxed text-body">{t('stats.songs.noRatings')}</p>
      )}
      <table className="mt-4 w-full text-left">
        <caption className="sr-only">{t('stats.songs.caption')}</caption>
        <thead className="type-meta">
          <tr className="border-b border-rule">
            <th scope="col" className="w-10 py-2 pr-3 pl-1 text-left [font-weight:inherit]">
              {t('stats.songs.columns.day')}
            </th>
            <th scope="col" className="py-2 pr-3 text-left [font-weight:inherit]">
              {t('stats.songs.columns.song')}
            </th>
            <th scope="col" className="w-20 py-2 pr-3 text-right [font-weight:inherit] sm:w-28">
              {t('stats.songs.columns.opens')}
            </th>
            <th scope="col" className="w-24 py-2 pr-1 text-right [font-weight:inherit] sm:pr-3">
              {t('stats.songs.columns.average')}
            </th>
            <th scope="col" className="hidden w-24 py-2 pr-1 text-right [font-weight:inherit] sm:table-cell">
              {t('stats.songs.columns.count')}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ track, stats: entry }) => {
            const opens = entry?.opens ?? 0
            return (
              <tr key={track.id} className="border-b border-rule">
                <td className="py-3 pr-3 pl-1 align-middle text-sm font-semibold text-mute tabular-nums">{track.day === null ? '-' : pad(track.day)}</td>
                <td className="max-w-0 py-3 pr-3 align-middle">
                  <span className="block truncate font-semibold tracking-[-0.01em] text-ink">{track.title}</span>
                  <span className="block truncate text-sm text-mute">{track.artist}</span>
                </td>
                <td className={`py-3 pr-3 text-right align-middle text-lg font-semibold tabular-nums ${opens > 0 ? 'text-ink' : 'text-faint'}`}>
                  {opens > 0 || arrived(track.day) ? (
                    opens
                  ) : (
                    <>
                      <span aria-hidden="true">-</span>
                      <span className="sr-only">{t('stats.songs.notOpen')}</span>
                    </>
                  )}
                </td>
                <td className="py-3 pr-1 align-middle sm:pr-3">
                  {entry?.average != null ? (
                    <span className="flex flex-col items-end">
                      <span className="flex items-center gap-2">
                        <RatingFace score={faceFor(entry.average)} on className="size-7" />
                        <span className="text-lg font-semibold text-ink tabular-nums">{formatAverage(entry.average, i18n.language)}</span>
                      </span>
                      <span className="text-xs text-mute tabular-nums sm:hidden">{t('stats.ratings.votes', { count: entry.count })}</span>
                    </span>
                  ) : (
                    <span className="block text-right text-mute">{notYet}</span>
                  )}
                </td>
                <td className="hidden py-3 pr-1 text-right align-middle text-sm text-mute tabular-nums sm:table-cell">
                  {entry && entry.count > 0 ? t('stats.ratings.votes', { count: entry.count }) : ''}
                </td>
              </tr>
            )
          })}
        </tbody>
      </table>
    </section>
  )
}

/** The creator's view of how the calendar is doing: opens and ratings, per day and per song, never who. */
export function StatsPage() {
  const { id } = useParams()
  const calendarId = Number(id)
  const { t, i18n } = useTranslation()
  const [calendar, setCalendar] = useState<CalendarDetail | null>(null)
  const [stats, setStats] = useState<CalendarStats | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [sharing, setSharing] = useState(false)
  useDocumentTitle(t('titles.stats'), calendar?.title ?? null)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const [loadedCalendar, loadedStats] = await Promise.all([creatorApi.get(calendarId), creatorApi.stats(calendarId)])
        if (cancelled) return
        setCalendar(loadedCalendar)
        setStats(loadedStats)
        setError(null)
      } catch (caught) {
        if (!cancelled) setError(errorText(caught, t))
      }
    }
    const onVisible = () => {
      if (!document.hidden) void load()
    }
    void load()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [calendarId, t])

  const trackOn = useMemo(
    () => new Map((calendar?.tracks ?? []).flatMap((track) => (track.day === null ? [] : [[track.day, track] as const]))),
    [calendar],
  )

  if (!calendar || !stats) {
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

  const heard = stats.opens > 0 || stats.overall.count > 0
  const lastDay = addDays(calendar.start_date, calendar.day_count - 1)
  const over = lastDay <= new Date().toLocaleDateString('en-CA')

  return (
    <Layout wide>
      <header className="pt-8 sm:pt-12">
        <div className="flex flex-wrap items-end justify-between gap-x-8 gap-y-6">
          <div className="min-w-0">
            <p className="type-meta">{t('titles.stats')}</p>
            <h1 className="type-title mt-3 text-[clamp(2.5rem,8vw,4.75rem)] break-words">{calendar.title}</h1>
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
            {calendar.status === 'published' && (
              <a className="btn-ghost" href={calendar.share_url}>
                {t('my.view')}
              </a>
            )}
            {calendar.status === 'published' && (
              <button type="button" className="btn-ghost" onClick={() => setSharing(true)}>
                <ShareIcon size={16} />
                {t('publish.share')}
              </button>
            )}
            <Link to={`/studio/${calendar.id}`} className="btn-primary min-w-24">
              {t('my.edit')}
            </Link>
          </div>
        </div>
        {error && (
          <p className="mt-4 text-sm text-alert" role="alert">
            {error}
          </p>
        )}
      </header>
      {calendar.published_at === null ? (
        <p className={`${sectionClass} max-w-xl leading-relaxed text-mute`}>{t('stats.notPublished')}</p>
      ) : (
        <>
          {over && heard && <FinalTally calendar={calendar} stats={stats} />}
          <OpensSection calendar={calendar} stats={stats} trackOn={trackOn} />
          <RatingsSection calendar={calendar} stats={stats} trackOn={trackOn} />
          {heard && <SongTable calendar={calendar} stats={stats} />}
        </>
      )}
      {sharing && <PublishDialog calendar={calendar} editUrl={null} showEditLink={false} onClose={() => setSharing(false)} />}
    </Layout>
  )
}
