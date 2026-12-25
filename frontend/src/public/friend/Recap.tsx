import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { platformLabel } from '../../shared/platforms'
import type { PlatformKey, UnlockedTile } from '../../shared/types'
import { formatAverage } from '../creator/stats'
import { RatingFace } from './RatingFaces'
import { copyableList, recapSummary, youtubeQueue } from './recap'
import type { Score } from './scores'

type Props = {
  fromName: string
  drops: UnlockedTile[]
  opened: Set<number>
  ratings: Partial<Record<number, Score>>
  platform: PlatformKey | null
}

/** The last page of a calendar, kept short: what the friend heard, two ways to keep the songs, the list on request. */
export function Recap({ fromName, drops, opened, ratings, platform }: Props) {
  const { t, i18n } = useTranslation()
  const listId = useId()
  const summary = recapSummary(drops, opened, ratings)
  const queue = youtubeQueue(drops)
  // The queue is a YouTube address: it leads for a friend who listens there, and is one option among others for everyone else.
  const onYoutube = platform === 'youtube' || platform === 'youtube_music'
  const platformName = platform ? platformLabel(platform) : t('friend.recap.yourApp')
  const [listOpen, setListOpen] = useState(false)
  const [copy, setCopy] = useState<'idle' | 'done' | 'failed'>('idle')

  const copyList = async () => {
    try {
      await navigator.clipboard.writeText(copyableList(drops))
      setCopy('done')
    } catch {
      // Blocked clipboard: show the list so it can be selected by hand.
      setCopy('failed')
      setListOpen(true)
    }
  }

  return (
    <section className="relative mt-8 border-t border-rule pt-6" aria-labelledby="recap-title">
      <h2 id="recap-title" className="type-title text-[clamp(1.5rem,4.5vw,2rem)] text-gold">
        {t('friend.recap.title')}
      </h2>
      <p className="mt-2 max-w-xl text-body">
        {t('friend.recap.intro', { name: fromName, count: summary.total })}{' '}
        <span className="text-mute tabular-nums">
          {t('friend.recap.opened', { opened: summary.opened, total: summary.total })}
          {summary.average !== null && ` ${t('friend.recap.rated', { count: summary.rated, average: formatAverage(summary.average, i18n.language) })}`}
        </span>
      </p>
      <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-2">
        {queue && onYoutube && (
          <a className="btn-gold" href={queue.url} target="_blank" rel="noopener noreferrer">
            {t('friend.recap.listen')}
          </a>
        )}
        <button type="button" className={onYoutube && queue ? 'btn-ghost' : 'btn-gold'} onClick={() => void copyList()}>
          {t('friend.recap.copy')}
        </button>
        {queue && !onYoutube && (
          <a className="btn-ghost" href={queue.url} target="_blank" rel="noopener noreferrer">
            {t('friend.recap.listen')}
          </a>
        )}
        <button type="button" className="btn-quiet" aria-expanded={listOpen} aria-controls={listId} onClick={() => setListOpen((value) => !value)}>
          {listOpen ? t('friend.recap.hide') : t('friend.recap.show', { count: summary.total })}
        </button>
      </div>
      {queue && queue.count < summary.total && (
        <p className="mt-2 text-sm text-mute">{t('friend.recap.listenPartial', { found: queue.count, total: summary.total })}</p>
      )}
      <p role="status" className={copy === 'idle' ? 'sr-only' : `mt-2 text-sm ${copy === 'failed' ? 'text-alert' : 'text-mute'}`}>
        {copy === 'done' && t('friend.recap.copied', { platform: platformName })}
        {copy === 'failed' && t('friend.recap.copyFailed')}
      </p>
      <div id={listId}>
        {listOpen && (
          <>
            {platform && <p className="mt-6 text-sm text-mute">{t('friend.recap.listHint', { platform: platformName })}</p>}
            <ol className="mt-3 border-t border-rule" aria-label={t('friend.recap.listLabel')}>
              {drops.map((tile) => {
                const song = tile.track
                const score = ratings[tile.day]
                if (!song) return null
                return (
                  <li key={tile.day} className="flex items-center gap-3 border-b border-rule py-3 sm:gap-5">
                    <span className="w-8 shrink-0 text-sm font-semibold text-mute tabular-nums sm:w-10 sm:text-base">{String(tile.day).padStart(2, '0')}</span>
                    <SongName title={song.title} artist={song.artist} url={platform ? song.links[platform]?.url : undefined} />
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
          </>
        )}
      </div>
    </section>
  )
}

/** A song in the list: it opens on the friend's own platform when the calendar has a link there. */
function SongName({ title, artist, url }: { title: string; artist: string; url: string | undefined }) {
  const lines = (
    <>
      <span className="block truncate text-lg font-semibold tracking-[-0.01em] text-ink">{title}</span>
      <span className="block truncate text-mute">{artist}</span>
    </>
  )
  if (!url) return <span className="min-w-0 flex-1">{lines}</span>
  return (
    <a href={url} target="_blank" rel="noopener noreferrer" className="min-w-0 flex-1 underline-offset-4 hover:underline">
      {lines}
    </a>
  )
}
