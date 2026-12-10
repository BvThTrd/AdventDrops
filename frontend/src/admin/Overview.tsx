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
            {/* A phone reads it as rows, the name on the left and the number on the right; from sm up
                the same items are tiles in three columns. */}
            <dl className="mt-3 border-t border-rule sm:grid sm:grid-cols-3 sm:gap-x-6 sm:gap-y-6 sm:border-t-0">
              {group.tiles.map(({ key, label, watch }) => (
                <div
                  key={key}
                  className="flex items-baseline justify-between gap-4 border-b border-rule py-3 sm:block sm:border-t sm:border-b-0 sm:pt-3 sm:pb-0"
                >
                  <dt className="min-w-0 text-base text-mute sm:text-sm">{t(`console.overview.${label}`)}</dt>
                  <dd className={`type-title shrink-0 text-2xl tabular-nums sm:mt-1 sm:text-4xl ${watch && data[key] > 0 ? 'text-caution' : 'text-ink'}`}>{number.format(data[key])}</dd>
                </div>
              ))}
            </dl>
          </div>
        ))}
    </section>
  )
}
