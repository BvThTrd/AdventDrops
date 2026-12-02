import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PLATFORMS, platformLabel } from '../../shared/platforms'
import type { PlatformKey, PublicTrack } from '../../shared/types'
import { ArrowUpRightIcon, CloseIcon, PlayIcon } from '../../shared/ui/icons'
import { RatingFaces, type RatingProps } from './RatingFaces'
import { bestEmbed } from './tiles'

const PLAYER_HEIGHT: Partial<Record<PlatformKey, number>> = {
  spotify: 152,
  deezer: 150,
  apple_music: 175,
  soundcloud: 166,
  tidal: 120,
}

const OPEN_QUOTE = String.fromCharCode(0x201c)
const CLOSE_QUOTE = String.fromCharCode(0x201d)

type Props = {
  track: PublicTrack
  day: number
  date: string
  fromName: string
  platform: PlatformKey | null
  rating?: RatingProps
  onClose: () => void
}

export function SongCard({ track, day, date, fromName, platform, rating, onClose }: Props) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(false)
  const preferred = platform ?? 'spotify'
  const primary = track.links[preferred]
  const others = PLATFORMS.filter((item) => item.key !== preferred && track.links[item.key])
  const embed = bestEmbed(track, platform)

  return (
    <article
      className="relative mx-auto grid w-full max-w-4xl grid-cols-1 overflow-hidden rounded-2xl border border-rule bg-panel text-left sm:grid-cols-[minmax(0,0.95fr)_minmax(0,1.05fr)]"
      onClick={(event) => event.stopPropagation()}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label={t('common.close')}
        className="absolute top-3 right-3 z-10 flex size-11 items-center justify-center rounded-full bg-black/60 text-ink transition hover:bg-black"
      >
        <CloseIcon size={20} />
      </button>
      <div className="relative aspect-square bg-black sm:self-start">
        {track.artwork_url ? (
          <img src={track.artwork_url} alt="" className="absolute inset-0 size-full object-cover" />
        ) : (
          <span className="type-poster type-outline absolute inset-0 flex items-center justify-center text-[9rem]" aria-hidden="true">
            {String(day).padStart(2, '0')}
          </span>
        )}
      </div>
      <div className="flex flex-col gap-6 p-5 sm:p-8">
        <div className="pr-10">
          <p className="type-poster text-[clamp(2.1rem,8vw,3.6rem)] text-ink">{track.artist}</p>
          <h2 className="type-title mt-3 text-[clamp(1.5rem,5vw,2.1rem)] leading-tight">{track.title}</h2>
          <p className="type-meta mt-4">
            {t('friend.dayLabel', { day })} {String.fromCharCode(0xb7)} {date}
          </p>
        </div>
        {track.note && (
          <blockquote className="border-l border-white/40 pl-4">
            <p className="text-lg leading-snug whitespace-pre-line text-ink">
              {OPEN_QUOTE}
              {track.note}
              {CLOSE_QUOTE}
            </p>
            <footer className="mt-2 text-sm text-mute">{fromName}</footer>
          </blockquote>
        )}
        <div className="flex flex-col gap-3">
          {primary && (
            <a href={primary.url} target="_blank" rel="noopener noreferrer" className="btn-primary min-h-13 w-full text-base">
              {primary.badge === 'search'
                ? t('friend.searchOn', { platform: platformLabel(preferred) })
                : t('friend.openOn', { platform: platformLabel(preferred) })}
              <ArrowUpRightIcon size={18} />
            </a>
          )}
          {embed &&
            (playing ? (
              <iframe
                src={embed.url}
                title={t('friend.player', { platform: platformLabel(embed.platform) })}
                className={`w-full rounded-xl ${embed.platform === 'youtube' || embed.platform === 'youtube_music' ? 'aspect-video' : ''}`}
                height={PLAYER_HEIGHT[embed.platform]}
                allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
                loading="lazy"
              />
            ) : (
              <button type="button" className="btn-ghost w-full" onClick={() => setPlaying(true)}>
                <PlayIcon size={16} />
                {t('friend.playHere', { platform: platformLabel(embed.platform) })}
              </button>
            ))}
        </div>
        {rating && (
          <div className="border-t border-rule pt-5">
            <RatingFaces {...rating} />
          </div>
        )}
        {others.length > 0 && (
          <ul className="border-t border-rule">
            {others.map((item) => {
              const link = track.links[item.key]
              return link ? (
                <li key={item.key} className="border-b border-rule">
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="flex min-h-12 items-center justify-between gap-3 text-[0.95rem] text-body transition hover:text-ink"
                  >
                    <span>{item.label}</span>
                    <span className="flex items-center gap-2 text-mute">
                      {link.badge === 'search' && <span className="text-xs">{t('badges.search')}</span>}
                      <ArrowUpRightIcon size={16} />
                    </span>
                  </a>
                </li>
              ) : null
            })}
          </ul>
        )}
        {track.songlink_url && (
          <a href={track.songlink_url} target="_blank" rel="noopener noreferrer" className="btn-quiet self-start">
            {t('friend.morePlatforms')}
          </a>
        )}
      </div>
    </article>
  )
}
