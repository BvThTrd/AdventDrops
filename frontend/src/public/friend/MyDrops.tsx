import { useTranslation } from 'react-i18next'
import { platformLabel } from '../../shared/platforms'
import type { PlatformKey, Tile, UnlockedTile } from '../../shared/types'
import { ArrowUpRightIcon } from '../../shared/ui/icons'
import { RatingFace } from './RatingFaces'
import type { Score } from './scores'

type Props = {
  tiles: Tile[]
  opened: Set<number>
  platform: PlatformKey | null
  ratings: Partial<Record<number, Score>>
  onShow: (tile: UnlockedTile) => void
}

export function MyDrops({ tiles, opened, platform, ratings, onShow }: Props) {
  const { t } = useTranslation()
  const drops = tiles
    .filter((tile): tile is UnlockedTile => tile.state === 'unlocked' && tile.track !== null && opened.has(tile.day))
    .sort((left, right) => right.day - left.day)

  if (drops.length === 0) {
    return <p className="border-y border-rule py-10 text-center text-lg text-mute">{t('friend.noDrops')}</p>
  }

  return (
    <ul className="border-t border-rule">
      {drops.map((tile) => {
        const track = tile.track!
        const link = track.links[platform ?? 'spotify']
        const score = ratings[tile.day]
        return (
          <li key={tile.day} className="flex items-center gap-3 border-b border-rule py-3 sm:gap-5">
            <button type="button" onClick={() => onShow(tile)} className="flex min-w-0 flex-1 items-center gap-3 text-left sm:gap-5">
              <span className="w-8 shrink-0 text-sm font-semibold text-mute tabular-nums sm:w-10 sm:text-base">
                {String(tile.day).padStart(2, '0')}
              </span>
              {track.artwork_url ? (
                <img src={track.artwork_url} alt="" className="size-14 shrink-0 rounded-[3px] object-cover sm:size-16" />
              ) : (
                <span className="size-14 shrink-0 rounded-[3px] border border-rule sm:size-16" aria-hidden="true" />
              )}
              <span className="min-w-0 flex-1">
                <span className="block truncate text-lg font-semibold tracking-[-0.01em] text-ink">{track.title}</span>
                <span className="block truncate text-mute">{track.artist}</span>
              </span>
              {score !== undefined && (
                <span className="flex shrink-0 items-center" title={t(`rating.labels.${score}`)}>
                  <RatingFace score={score} on className="size-8" />
                  <span className="sr-only">{t('rating.yours', { label: t(`rating.labels.${score}`) })}</span>
                </span>
              )}
            </button>
            {link && (
              <a
                href={link.url}
                target="_blank"
                rel="noopener noreferrer"
                className="btn-ghost shrink-0 px-3.5 text-sm"
                aria-label={t('friend.openOn', { platform: platformLabel(platform ?? 'spotify') })}
              >
                <span className="hidden sm:inline">{platformLabel(platform ?? 'spotify')}</span>
                <ArrowUpRightIcon size={16} />
              </a>
            )}
          </li>
        )
      })}
    </ul>
  )
}
