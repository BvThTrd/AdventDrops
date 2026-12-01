import { motion, useAnimationControls } from 'motion/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Tile } from '../../shared/types'
import { LockIcon, MusicIcon } from '../../shared/ui/icons'
import { countdown, tileSize, tileStatus, type TileStatus } from './tiles'

type Props = {
  tiles: Tile[]
  dayCount: number
  slug: string
  opened: Set<number>
  now: number
  onOpen: (tile: Tile) => void
}

const SIZE_CLASSES = { big: 'col-span-2 row-span-2', wide: 'col-span-2', normal: '' }
const STATUS_CLASSES: Record<TileStatus, string> = {
  locked: 'glass text-ink/70',
  today: 'border border-gold/70 bg-gold/10 text-ink shadow-[0_0_28px_rgb(255_201_74/0.45)]',
  missed: 'border border-mint/50 bg-mint/10 text-ink',
  opened: 'border border-white/10 bg-night-700 text-ink',
  empty: 'border border-dashed border-white/15 bg-white/[0.03] text-mute',
}

function Countdown({ unlockAt, now }: { unlockAt: string; now: number }) {
  const { t } = useTranslation()
  const { days, hours, minutes } = countdown(unlockAt, now)
  if (days > 0) return <>{t('friend.inDays', { days, hours })}</>
  if (hours > 0) return <>{t('friend.inHours', { hours, minutes })}</>
  return <>{t('friend.inMinutes', { minutes: Math.max(1, minutes) })}</>
}

function TileButton({ tile, dayCount, slug, status, now, onOpen }: { tile: Tile; dayCount: number; slug: string; status: TileStatus; now: number; onOpen: (tile: Tile) => void }) {
  const { t } = useTranslation()
  const controls = useAnimationControls()
  const [peeking, setPeeking] = useState(false)
  const size = tileSize(tile.day, dayCount, slug)
  const finale = tile.day === dayCount
  const cover = tile.state === 'unlocked' && status === 'opened' ? tile.track?.artwork_url : null

  const press = () => {
    if (status === 'locked') {
      void controls.start({ x: [0, -9, 9, -6, 6, 0], transition: { duration: 0.4 } })
      setPeeking(true)
      window.setTimeout(() => setPeeking(false), 1300)
      return
    }
    onOpen(tile)
  }

  return (
    <li className={`relative ${SIZE_CLASSES[size]}`}>
      <motion.button
        type="button"
        animate={controls}
        whileTap={{ scale: 0.96 }}
        onClick={press}
        className={`relative flex size-full flex-col justify-between overflow-hidden rounded-2xl p-3 text-left transition ${STATUS_CLASSES[status]} ${
          finale && status === 'locked' ? 'border border-gold/40 bg-gold/5' : ''
        }`}
        aria-label={t(`friend.tile.${status}`, { day: tile.day })}
      >
        {cover && <img src={cover} alt="" className="absolute inset-0 size-full object-cover" />}
        {cover && <span className="absolute inset-0 bg-gradient-to-t from-night-950/80 to-transparent" />}
        <span className={`relative font-display font-bold ${size === 'big' ? 'text-5xl' : 'text-3xl'} ${finale ? 'text-gold' : ''}`}>{tile.day}</span>
        <span className="relative flex items-center gap-1.5 text-xs">
          {status === 'locked' && (
            <>
              <LockIcon size={13} />
              <Countdown unlockAt={tile.unlock_at} now={now} />
            </>
          )}
          {status === 'today' && (
            <span className="flex items-end gap-0.5" aria-hidden="true">
              {[0, 1, 2, 3].map((bar) => (
                <span key={bar} className="eq-bar h-3 w-1 rounded-full bg-gold" style={{ animationDelay: `${bar * 140}ms`, animationDuration: '700ms' }} />
              ))}
            </span>
          )}
          {status === 'today' && <span className="font-semibold text-gold">{t('friend.openNow')}</span>}
          {status === 'missed' && <span className="font-semibold text-mint">{t('friend.catchUp')}</span>}
          {status === 'empty' && <span>{t('friend.comingSoon')}</span>}
          {status === 'opened' && !cover && <MusicIcon size={14} />}
        </span>
      </motion.button>
      {peeking && (
        <motion.span
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: -4 }}
          exit={{ opacity: 0 }}
          className="pointer-events-none absolute -top-3 left-1/2 z-10 -translate-x-1/2 whitespace-nowrap rounded-full bg-neon px-3 py-1 text-xs font-semibold text-white shadow-lg"
          role="status"
        >
          {t('friend.noPeeking')}
        </motion.span>
      )}
    </li>
  )
}

export function TileGrid({ tiles, dayCount, slug, opened, now, onOpen }: Props) {
  return (
    <ol className="grid grid-flow-dense auto-rows-[104px] grid-cols-3 gap-2.5 sm:auto-rows-[124px] sm:grid-cols-4 lg:grid-cols-6">
      {tiles.map((tile) => (
        <TileButton
          key={tile.day}
          tile={tile}
          dayCount={dayCount}
          slug={slug}
          status={tileStatus(tile, opened, now)}
          now={now}
          onOpen={onOpen}
        />
      ))}
    </ol>
  )
}
