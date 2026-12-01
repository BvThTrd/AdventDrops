import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PLATFORMS, platformLabel } from '../../shared/platforms'
import type { PlatformKey, PublicTrack } from '../../shared/types'
import { ExternalIcon, MusicIcon } from '../../shared/ui/icons'
import { bestEmbed } from './tiles'

const PLAYER_HEIGHT: Partial<Record<PlatformKey, number>> = {
  spotify: 152,
  deezer: 150,
  apple_music: 175,
  soundcloud: 166,
  tidal: 120,
}

type Props = { track: PublicTrack; day: number; fromName: string; platform: PlatformKey | null }

export function SongCard({ track, day, fromName, platform }: Props) {
  const { t } = useTranslation()
  const [playing, setPlaying] = useState(false)
  const preferred = platform ?? 'spotify'
  const primary = track.links[preferred]
  const others = PLATFORMS.filter((item) => item.key !== preferred && track.links[item.key])
  const embed = bestEmbed(track, platform)

  return (
    <article className="glass mx-auto w-full max-w-md rounded-3xl p-5 text-left" onClick={(event) => event.stopPropagation()}>
      <div className="flex items-center gap-4">
        {track.artwork_url ? (
          <img src={track.artwork_url} alt="" className="size-24 shrink-0 rounded-2xl object-cover shadow-lg" />
        ) : (
          <span className="flex size-24 shrink-0 items-center justify-center rounded-2xl bg-white/5 text-gold">
            <MusicIcon size={36} />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-xs uppercase tracking-widest text-gold">{t('friend.dayLabel', { day })}</p>
          <h2 className="mt-1 font-display text-xl font-bold leading-tight">{track.title}</h2>
          <p className="mt-1 text-mute">{track.artist}</p>
        </div>
      </div>
      {track.note && (
        <blockquote className="mt-4 rounded-2xl border border-white/10 bg-white/5 p-3 text-sm text-ink/90">
          <p className="whitespace-pre-line">{track.note}</p>
          <footer className="mt-1 text-xs text-mute">{fromName}</footer>
        </blockquote>
      )}
      {primary && (
        <a href={primary.url} target="_blank" rel="noopener noreferrer" className="btn-primary mt-4 w-full">
          {primary.badge === 'search'
            ? t('friend.searchOn', { platform: platformLabel(preferred) })
            : t('friend.openOn', { platform: platformLabel(preferred) })}
          <ExternalIcon size={16} />
        </a>
      )}
      {embed &&
        (playing ? (
          <iframe
            src={embed.url}
            title={t('friend.player', { platform: platformLabel(embed.platform) })}
            className={`mt-4 w-full rounded-2xl ${embed.platform === 'youtube' || embed.platform === 'youtube_music' ? 'aspect-video' : ''}`}
            height={PLAYER_HEIGHT[embed.platform]}
            allow="autoplay; clipboard-write; encrypted-media; fullscreen; picture-in-picture"
            loading="lazy"
          />
        ) : (
          <button type="button" className="btn-ghost mt-3 w-full" onClick={() => setPlaying(true)}>
            {t('friend.playHere', { platform: platformLabel(embed.platform) })}
          </button>
        ))}
      {others.length > 0 && (
        <ul className="mt-4 flex flex-wrap gap-2">
          {others.map((item) => {
            const link = track.links[item.key]
            return link ? (
              <li key={item.key}>
                <a
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                    link.badge === 'search' ? 'border-white/10 text-mute' : 'border-white/20 text-ink/90 hover:bg-white/10'
                  }`}
                >
                  <span className="size-2 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </a>
              </li>
            ) : null
          })}
        </ul>
      )}
      {track.songlink_url && (
        <a href={track.songlink_url} target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-xs text-mute underline hover:text-ink">
          {t('friend.morePlatforms')}
        </a>
      )}
    </article>
  )
}
