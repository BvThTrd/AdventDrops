import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { CalendarDetail, FriendCalendar } from '../../shared/types'
import { errorText } from '../errorText'
import { addDays, browserTimezone, creatorApi, formatDay } from './api'

export function PreviewPanel({ calendar }: { calendar: CalendarDetail }) {
  const { t, i18n } = useTranslation()
  const [step, setStep] = useState(1)
  const [view, setView] = useState<FriendCalendar | null>(null)
  const [error, setError] = useState<string | null>(null)
  const asOf = addDays(calendar.start_date, step - 1)

  useEffect(() => {
    let cancelled = false
    const timer = window.setTimeout(async () => {
      try {
        const loaded = await creatorApi.preview(calendar.id, asOf, browserTimezone())
        if (!cancelled) setView(loaded)
      } catch (caught) {
        if (!cancelled) setError(errorText(caught, t))
      }
    }, 200)
    return () => {
      cancelled = true
      window.clearTimeout(timer)
    }
  }, [asOf, calendar.id, calendar.tracks, t])

  return (
    <section>
      <h2 className="text-xl font-semibold tracking-[-0.02em]">{t('studio.preview.title')}</h2>
      <label className="mt-3 block text-sm text-mute">
        {t('studio.preview.pretend', { date: formatDay(asOf, i18n.language) })}
        <input
          type="range"
          className="mt-3 w-full"
          min={0}
          max={calendar.day_count}
          value={step}
          onChange={(event) => setStep(Number(event.target.value))}
        />
      </label>
      {error && <p className="mt-2 text-sm text-alert">{error}</p>}
      <ol className="mt-5 flex flex-wrap items-start gap-x-4 gap-y-2.5 border-t border-rule pt-4">
        {view?.tiles.map((tile) => {
          const track = tile.state === 'unlocked' ? tile.track : null
          const waiting = tile.state === 'locked' && tile.booked
          return (
            <li key={tile.day} className="flex max-w-full items-start gap-0.5">
              <span className="mt-0.5 text-[0.65rem] font-semibold text-mute tabular-nums">{String(tile.day).padStart(2, '0')}</span>
              <span
                className={`type-poster min-w-0 truncate ${tile.day === calendar.day_count ? 'text-5xl' : 'text-2xl'} ${
                  waiting ? 'text-faint' : track ? 'text-ink' : 'text-faint opacity-60'
                }`}
                title={track ? `${track.artist} - ${track.title}` : undefined}
              >
                {waiting ? t('friend.tba') : track ? track.artist : t('friend.tbd')}
              </span>
            </li>
          )
        })}
      </ol>
      <p className="mt-4 text-xs text-faint">{t('studio.preview.hint')}</p>
      <Link to={`/studio/${calendar.id}/preview?as_of=${asOf}`} className="btn-ghost mt-4 w-full">
        {t('studio.preview.full')}
      </Link>
    </section>
  )
}
