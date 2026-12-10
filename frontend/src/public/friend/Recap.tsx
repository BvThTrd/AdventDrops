import { useTranslation } from 'react-i18next'
import { platformLabel } from '../../shared/platforms'
import type { PlatformKey, UnlockedTile } from '../../shared/types'
import { formatAverage } from '../creator/stats'
import { RatingFace } from './RatingFaces'
import { playlistText, recapSummary } from './recap'
import type { Score } from './scores'

type Props = {
  slug: string
  title: string
  fromName: string
  drops: UnlockedTile[]
  opened: Set<number>
  ratings: Partial<Record<number, Score>>
  platform: PlatformKey | null
}

/** The last page of a calendar: what the friend heard and rated, and the whole lineup to keep. */
export function Recap({ slug, title, fromName, drops, opened, ratings, platform }: Props) {
  const { t, i18n } = useTranslation()
  const summary = recapSummary(drops, opened, ratings)
  const chosen = platformLabel(platform ?? 'spotify')

  const download = () => {
    const blob = new Blob([playlistText(title, fromName, drops, platform)], { type: 'text/plain;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = `${slug}.txt`
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section className="relative mt-12 border-t border-rule pt-8" aria-labelledby="recap-title">
      <h2 id="recap-title" className="type-title text-[clamp(2rem,6vw,3.25rem)] text-gold">
        {t('friend.recap.title')}
      </h2>
      <p className="mt-3 max-w-xl text-body">{t('friend.recap.intro', { name: fromName, count: summary.total })}</p>
      <p className="mt-2 text-mute tabular-nums">
        {t('friend.recap.opened', { opened: summary.opened, total: summary.total })}
        {summary.average !== null && ` ${t('friend.recap.rated', { count: summary.rated, average: formatAverage(summary.average, i18n.language) })}`}
      </p>
      <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="button" className="btn-gold" onClick={download}>
          {t('friend.recap.export')}
        </button>
        <span className="text-sm text-mute">{t('friend.recap.exportHint', { platform: chosen })}</span>
      </div>
      <ol className="mt-8 border-t border-rule" aria-label={t('friend.recap.listLabel')}>
        {drops.map((tile) => {
          const song = tile.track
          const score = ratings[tile.day]
          if (!song) return null
          return (
            <li key={tile.day} className="flex items-center gap-3 border-b border-rule py-3 sm:gap-5">
              <span className="w-8 shrink-0 text-sm font-semibold text-mute tabular-nums sm:w-10 sm:text-base">{String(tile.day).padStart(2, '0')}</span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-semibold tracking-[-0.01em] text-ink">{song.title}</span>
                <span className="block truncate text-mute">{song.artist}</span>
              </span>
              {score !== undefined ? (
                <span className="flex shrink-0 items-center" title={t(`rating.labels.${score}`)}>
                  <RatingFace score={score} on className="size-8" />
                  <span className="sr-only">{t('rating.yours', { label: t(`rating.labels.${score}`) })}</span>
                </span>
              ) : (
                !opened.has(tile.day) && <span className="shrink-0 text-sm text-faint">{t('friend.recap.notOpened')}</span>
              )}
            </li>
          )
        })}
      </ol>
    </section>
  )
}
