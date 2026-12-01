import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import type { CalendarDetail, FriendCalendar } from '../../shared/types'
import { LockIcon, MusicIcon } from '../../shared/ui/icons'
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
    <section className="glass rounded-3xl p-5">
      <h2 className="font-display font-semibold">{t('studio.preview.title')}</h2>
      <label className="mt-3 block text-sm text-mute">
        {t('studio.preview.pretend', { date: formatDay(asOf, i18n.language) })}
        <input
          type="range"
          className="mt-2 w-full accent-gold"
          min={0}
          max={calendar.day_count}
          value={step}
          onChange={(event) => setStep(Number(event.target.value))}
        />
      </label>
      {error && <p className="mt-2 text-sm text-neon">{error}</p>}
      <ol className="mt-4 grid grid-cols-4 gap-2 sm:grid-cols-6">
        {view?.tiles.map((tile) => (
          <li
            key={tile.day}
            className={`relative flex aspect-square items-center justify-center overflow-hidden rounded-xl border text-xs ${
              tile.state === 'locked' ? 'border-white/10 bg-white/[0.04] text-mute' : 'border-gold/40 bg-night-700'
            }`}
            title={tile.state === 'unlocked' && tile.track ? `${tile.track.artist} - ${tile.track.title}` : undefined}
          >
            {tile.state === 'unlocked' && tile.track?.artwork_url ? (
              <img src={tile.track.artwork_url} alt="" className="absolute inset-0 size-full object-cover opacity-80" />
            ) : tile.state === 'locked' ? (
              <LockIcon size={14} />
            ) : (
              <MusicIcon size={14} className="text-gold" />
            )}
            <span className="absolute left-1 top-1 rounded bg-night-950/70 px-1 font-display text-[10px] text-ink">{tile.day}</span>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-xs text-mute">{t('studio.preview.hint')}</p>
      <Link to={`/studio/${calendar.id}/preview?as_of=${asOf}`} className="btn-ghost mt-3 w-full">
        {t('studio.preview.full')}
      </Link>
    </section>
  )
}
