import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { adminApi, type AdminOverview } from './api'

type Tile = { key: keyof AdminOverview; label: string; watch?: boolean }
type Group = { name: string; tiles: Tile[] }

// "watch" tiles turn amber when above zero: they are what the admin may need to act on.
const GROUPS: Group[] = [
  {
    name: 'calendars',
    tiles: [
      { key: 'calendars_published', label: 'published' },
      { key: 'calendars_draft', label: 'draft' },
      { key: 'calendars_disabled', label: 'disabled' },
    ],
  },
  {
    name: 'activity',
    tiles: [
      { key: 'songs', label: 'songs' },
      { key: 'opens', label: 'opens' },
      { key: 'ratings', label: 'ratings' },
    ],
  },
  {
    name: 'watch',
    tiles: [
      { key: 'open_reports', label: 'reports', watch: true },
      { key: 'invites_active', label: 'invitesActive' },
      { key: 'invites_low', label: 'invitesLow', watch: true },
    ],
  },
]

/** The Dashboard tab: the site's numbers as they stand now, fetched each time the tab opens. */
export function Overview() {
  const { t, i18n } = useTranslation()
  const [data, setData] = useState<AdminOverview | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    let cancelled = false
    adminApi
      .overview()
      .then((overview) => {
        if (!cancelled) setData(overview)
      })
      .catch(() => {
        if (!cancelled) setFailed(true)
      })
    return () => {
      cancelled = true
    }
  }, [])

  const number = new Intl.NumberFormat(i18n.language)
  return (
    <section>
      <h1 className="type-title text-3xl">{t('console.views.dashboard')}</h1>
      {failed && (
        <p role="alert" className="mt-5 text-alert">
          {t('console.failed')}
        </p>
      )}
      {!data && !failed && <p className="mt-5 text-mute">{t('common.loading')}</p>}
      {data &&
        GROUPS.map((group) => (
          <div key={group.name} className="mt-8">
            <h2 className="type-meta">{t(`console.overview.groups.${group.name}`)}</h2>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-6 sm:grid-cols-3">
              {group.tiles.map(({ key, label, watch }) => (
                <div key={key} className="border-t border-rule pt-3">
                  <dt className="text-sm text-mute">{t(`console.overview.${label}`)}</dt>
                  <dd className={`type-title mt-1 text-4xl tabular-nums ${watch && data[key] > 0 ? 'text-caution' : 'text-ink'}`}>{number.format(data[key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
    </section>
  )
}
