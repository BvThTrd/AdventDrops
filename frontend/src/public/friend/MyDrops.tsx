import { useTranslation } from 'react-i18next'
import { platformLabel } from '../../shared/platforms'
import type { PlatformKey, Tile, UnlockedTile } from '../../shared/types'
import { MusicIcon } from '../../shared/ui/icons'

type Props = {
  tiles: Tile[]
  opened: Set<number>
  platform: PlatformKey | null
  onShow: (tile: UnlockedTile) => void
}

export function MyDrops({ tiles, opened, platform, onShow }: Props) {
  const { t } = useTranslation()
  const drops = tiles
    .filter((tile): tile is UnlockedTile => tile.state === 'unlocked' && tile.track !== null && opened.has(tile.day))
    .sort((left, right) => right.day - left.day)

  if (drops.length === 0) {
    return <p className="glass rounded-2xl p-6 text-center text-mute">{t('friend.noDrops')}</p>
  }

  return (
    <ul className="space-y-2">
      {drops.map((tile) => {
        const track = tile.track!
        const link = track.links[platform ?? 'spotify']
        return (
          <li key={tile.day} className="glass flex items-center gap-3 rounded-2xl p-3">
            <button type="button" onClick={() => onShow(tile)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
              {track.artwork_url ? (
                <img src={track.artwork_url} alt="" className="size-14 shrink-0 rounded-xl object-cover" />
              ) : (
                <span className="flex size-14 shrink-0 items-center justify-center rounded-xl bg-white/5 text-gold">
                  <MusicIcon />
                </span>
              )}
              <span className="min-w-0">
                <span className="block text-xs text-gold">{t('friend.dayLabel', { day: tile.day })}</span>
                <span className="block truncate font-semibold">{track.title}</span>
                <span className="block truncate text-sm text-mute">{track.artist}</span>
              </span>
            </button>
            {link && (
              <a href={link.url} target="_blank" rel="noopener noreferrer" className="btn-ghost shrink-0 px-3 py-1.5 text-xs">
                {platformLabel(platform ?? 'spotify')}
              </a>
            )}
          </li>
        )
      })}
    </ul>
  )
}
