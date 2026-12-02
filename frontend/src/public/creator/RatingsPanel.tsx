import { useEffect, useId, useMemo, useState, type KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarDetail, CalendarRatings, ScoreStats, Track } from '../../shared/types'
import { Segmented } from '../../shared/ui/Segmented'
import { errorText } from '../errorText'
import { RatingFace } from '../friend/RatingFaces'
import { SCORES } from '../friend/scores'
import { creatorApi } from './api'
import { averagesByDay, dayTicks, faceFor, formatAverage, songRows, type SongOrder } from './ratings'

const pad = (day: number) => String(day).padStart(2, '0')
const STEP = 100 / SCORES.length

function Distribution({ stats }: { stats: ScoreStats }) {
  const { t } = useTranslation()
  return (
    <div className="mt-9">
      <h3 className="type-meta">{t('studio.ratings.distribution')}</h3>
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
                {t('studio.ratings.share', { label: t(`rating.labels.${score}`), count: votes, percent: Math.round(share * 100) })}
              </span>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

type ChartProps = { dayCount: number; byDay: Map<number, ScoreStats>; trackOn: Map<number, Track> }

/** The running order as columns: one per day, as tall as the day's average, faces marking the scale. */
function DayChart({ dayCount, byDay, trackOn }: ChartProps) {
  const { t, i18n } = useTranslation()
  const [active, setActive] = useState<number | null>(null)
  const days = Array.from({ length: dayCount }, (_, index) => index + 1)
  const rated = days.filter((day) => byDay.has(day))
  const ticks = dayTicks(dayCount)
  const columns = { gridTemplateColumns: `repeat(${dayCount}, minmax(0, 1fr))` }
  const shown = active === null ? undefined : byDay.get(active)
  const track = active === null ? undefined : trackOn.get(active)

  const step = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = active === null ? -1 : rated.indexOf(active)
    const moves: Record<string, number | undefined> = {
      ArrowRight: rated[Math.min(index + 1, rated.length - 1)],
      ArrowLeft: rated[Math.max(index - 1, 0)],
      Home: rated[0],
      End: rated[rated.length - 1],
    }
    if (!(event.key in moves)) return
    event.preventDefault()
    setActive(moves[event.key] ?? null)
  }

  return (
    <figure className="min-w-0">
      <figcaption className="flex min-h-7 flex-wrap items-center justify-between gap-x-4 gap-y-1">
        <span className="type-meta">{t('studio.ratings.perDay')}</span>
        {active !== null && shown?.average != null ? (
          <span className="flex min-w-0 items-center gap-2 text-sm" aria-hidden="true">
            <span className="font-semibold text-ink">{t('studio.board.day', { day: active })}</span>
            <RatingFace score={faceFor(shown.average)} on className="size-5 shrink-0" />
            <span className="font-semibold text-ink tabular-nums">{formatAverage(shown.average, i18n.language)}</span>
            <span className="text-mute">{t('studio.ratings.votes', { count: shown.count })}</span>
            {track && <span className="hidden max-w-[11rem] truncate text-mute sm:inline">{track.artist}</span>}
          </span>
        ) : (
          rated.length > 0 && <span className="text-xs text-faint">{t('studio.ratings.chartHint')}</span>
        )}
      </figcaption>
      <div className="mt-5 grid grid-cols-[1.5rem_minmax(0,1fr)] gap-x-3">
        <div className="relative h-48" aria-hidden="true">
          {SCORES.map((score) => (
            <span key={score} className="absolute left-0 -translate-y-1/2" style={{ top: `${100 - score * STEP}%` }}>
              <RatingFace score={score} className="face-tick size-6 text-mute" />
            </span>
          ))}
        </div>
        <div
          className="relative h-48 rounded-sm border-b border-rule-strong focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white"
          role="group"
          aria-label={t('studio.ratings.chartLabel')}
          tabIndex={rated.length > 0 ? 0 : -1}
          onKeyDown={step}
          onFocus={() => setActive((current) => current ?? rated[0] ?? null)}
          onBlur={() => setActive(null)}
          onPointerLeave={() => setActive(null)}
        >
          {SCORES.map((score) => (
            <span key={score} className="absolute inset-x-0 border-t border-rule" style={{ bottom: `${score * STEP}%` }} aria-hidden="true" />
          ))}
          <div className="absolute inset-0 grid" style={columns} aria-hidden="true">
            {days.map((day) => {
              const stats = byDay.get(day)
              return (
                <div key={day} className="relative h-full" onPointerEnter={() => setActive(stats ? day : null)}>
                  {stats?.average != null && (
                    <span
                      className={`absolute bottom-0 left-1/2 w-[min(0.75rem,50%)] -translate-x-1/2 rounded-t-[4px] transition-colors duration-150 ${
                        active === day ? 'bg-white' : active === null ? 'bg-white/80' : 'bg-white/25'
                      }`}
                      style={{ height: `${stats.average * STEP}%` }}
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
        {active !== null && shown?.average != null
          ? t('studio.ratings.dayDetail', {
              day: active,
              artist: track?.artist ?? '',
              average: formatAverage(shown.average, i18n.language),
              votes: t('studio.ratings.votes', { count: shown.count }),
            })
          : ''}
      </p>
    </figure>
  )
}

function SongTable({ calendar, ratings }: { calendar: CalendarDetail; ratings: CalendarRatings }) {
  const { t, i18n } = useTranslation()
  const [order, setOrder] = useState<SongOrder>('order')
  const rows = songRows(calendar.tracks, ratings, order)
  return (
    <div className="mt-12">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <h3 className="text-lg font-semibold tracking-[-0.02em] text-ink">{t('studio.ratings.songs')}</h3>
        <div className="w-full sm:w-80">
          <Segmented name="ratings-order" options={['order', 'best'] as const} value={order} label={(option) => t(`studio.ratings.sort.${option}`)} onChange={setOrder} />
        </div>
      </div>
      <table className="mt-4 w-full border-t border-rule text-left">
        <caption className="sr-only">{t('studio.ratings.songsCaption')}</caption>
        <thead className="sr-only">
          <tr>
            <th scope="col">{t('studio.ratings.columns.day')}</th>
            <th scope="col">{t('studio.ratings.columns.song')}</th>
            <th scope="col">{t('studio.ratings.columns.average')}</th>
            <th scope="col">{t('studio.ratings.columns.count')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(({ track, stats }) => (
            <tr key={track.id} className="border-b border-rule">
              <td className="w-10 py-3 pl-1 align-middle text-sm font-semibold text-mute tabular-nums">{track.day === null ? '-' : pad(track.day)}</td>
              <td className="max-w-0 py-3 pr-3 align-middle">
                <span className="block truncate font-semibold tracking-[-0.01em] text-ink">{track.title}</span>
                <span className="block truncate text-sm text-mute">{track.artist}</span>
              </td>
              <td className="w-24 py-3 pr-3 align-middle">
                {stats?.average != null ? (
                  <span className="flex items-center justify-end gap-2">
                    <RatingFace score={faceFor(stats.average)} on className="size-7" />
                    <span className="text-lg font-semibold text-ink tabular-nums">{formatAverage(stats.average, i18n.language)}</span>
                  </span>
                ) : (
                  <span className="block text-right text-mute">
                    <span aria-hidden="true">-</span>
                    <span className="sr-only">{t('studio.ratings.notRated')}</span>
                  </span>
                )}
              </td>
              <td className="w-20 py-3 pr-1 text-right align-middle text-sm text-mute tabular-nums">
                {stats ? t('studio.ratings.votes', { count: stats.count }) : ''}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

/** What friends thought: the overall score as its face, how votes split, each day as a column, each song as a row. */
export function RatingsPanel({ calendar }: { calendar: CalendarDetail }) {
  const { t, i18n } = useTranslation()
  const headingId = useId()
  const [ratings, setRatings] = useState<CalendarRatings | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [open, setOpen] = useState(true)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const loaded = await creatorApi.ratings(calendar.id)
        if (cancelled) return
        setRatings(loaded)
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
  }, [calendar.id, t])

  const byDay = useMemo(() => (ratings ? averagesByDay(calendar.tracks, ratings) : new Map<number, ScoreStats>()), [calendar.tracks, ratings])
  const trackOn = useMemo(() => new Map(calendar.tracks.flatMap((track) => (track.day === null ? [] : [[track.day, track] as const]))), [calendar.tracks])

  const overall = ratings?.overall
  const voted = overall !== undefined && overall.count > 0 && overall.average !== null
  if (!error && (!ratings || (calendar.status !== 'published' && !voted))) return null

  return (
    <section className="mt-10 border-t border-rule pt-2" aria-labelledby={headingId}>
      <h2 id={headingId}>
        <button
          type="button"
          className="flex min-h-12 w-full flex-wrap items-center justify-between gap-x-4 text-left text-xl font-semibold tracking-[-0.02em] text-ink"
          aria-expanded={open}
          onClick={() => setOpen((value) => !value)}
        >
          {t('studio.ratings.title')}
          <span className="flex items-center gap-3 text-sm font-medium tracking-normal text-mute">
            {voted && overall.average !== null && (
              <span className="tabular-nums">{t('studio.ratings.summary', { average: formatAverage(overall.average, i18n.language), count: overall.count })}</span>
            )}
            <span className="text-2xl font-light" aria-hidden="true">
              {open ? '-' : '+'}
            </span>
          </span>
        </button>
      </h2>
      {open && error && (
        <p className="mt-2 text-sm text-alert" role="alert">
          {error}
        </p>
      )}
      {open && !error && !voted && <p className="mt-2 max-w-xl text-sm leading-relaxed text-mute">{t('studio.ratings.empty')}</p>}
      {open && !error && voted && ratings && overall.average !== null && (
        <div className="pb-4">
          <div className="mt-6 grid grid-cols-1 gap-x-16 gap-y-12 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
            <div>
              <p className="flex items-center gap-4">
                <RatingFace score={faceFor(overall.average)} on live className="size-16 shrink-0 text-ink" />
                <span className="type-title text-[clamp(4.5rem,13vw,6rem)] leading-none">{formatAverage(overall.average, i18n.language)}</span>
                <span className="self-end pb-1.5 text-xl text-mute">/ 5</span>
              </p>
              <p className="mt-4 text-body">
                {t('studio.ratings.byFriends', {
                  ratings: t('studio.ratings.votes', { count: overall.count }),
                  friends: t('studio.ratings.friends', { count: ratings.listeners }),
                })}
              </p>
              <Distribution stats={overall} />
            </div>
            <DayChart dayCount={calendar.day_count} byDay={byDay} trackOn={trackOn} />
          </div>
          <SongTable calendar={calendar} ratings={ratings} />
        </div>
      )}
    </section>
  )
}
