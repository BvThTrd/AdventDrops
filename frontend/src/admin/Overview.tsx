import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { adminApi, type AdminOverview } from './api'

type Tile = { key: keyof AdminOverview; label: string; watch?: boolean }

const TILES: Tile[] = [
  { key: 'calendars_published', label: 'published' },
  { key: 'calendars_draft', label: 'draft' },
  { key: 'calendars_disabled', label: 'disabled' },
  { key: 'songs', label: 'songs' },
  { key: 'opens', label: 'opens' },
  { key: 'ratings', label: 'ratings' },
  { key: 'open_reports', label: 'reports', watch: true },
  { key: 'invites_active', label: 'invitesActive' },
  { key: 'invites_low', label: 'invitesLow', watch: true },
]

/** The site's numbers as they stand now. `refresh` changes whenever something the numbers count may have changed. */
export function Overview({ refresh }: { refresh: string }) {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState<AdminOverview | null>(null)

  useEffect(() => {
    let cancelled = false
    adminApi
      .overview()
      .then((overview) => {
        if (!cancelled) setData(overview)
      })
      .catch(() => {
        // The numbers are a convenience: the console works without them.
      })
    return () => {
      cancelled = true
    }
  }, [refresh])

  if (!data) return null
  const number = new Intl.NumberFormat(i18n.language)
  return (
    <section aria-label={t('console.overview.title')} className="pt-8">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-6 sm:grid-cols-3 lg:grid-cols-5">
        {TILES.map(({ key, label, watch }) => (
          <div key={key} className="border-t border-rule pt-3">
            <dt className="text-sm text-mute">{t(`console.overview.${label}`)}</dt>
            <dd className={`type-title mt-1 text-3xl tabular-nums ${watch && data[key] > 0 ? 'text-caution' : 'text-ink'}`}>{number.format(data[key])}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}
