import { AnimatePresence, motion, useAnimationControls } from 'motion/react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { Tile } from '../../shared/types'
import { addDays, formatDay } from '../creator/api'
import { Countdown } from './Countdown'
import { tileSize, tileStatus, type TileStatus } from './tiles'

type Props = {
  tiles: Tile[]
  dayCount: number
  startDate: string
  slug: string
  opened: Set<number>
  now: number
  nextDay: number | null
  onOpen: (tile: Tile) => void
}

type Size = ReturnType<typeof tileSize>

const NAME_SIZES: Record<Size, string> = {
  big: 'text-[clamp(3.4rem,17vw,7.25rem)]',
  wide: 'text-[clamp(2.1rem,9.2vw,4.25rem)]',
  normal: 'text-[clamp(1.6rem,6.6vw,2.75rem)]',
}

const NAME_STYLES: Record<TileStatus, string> = {
  opened: 'text-ink',
  today: 'text-ink',
  missed: 'type-outline underline decoration-white decoration-2 underline-offset-[0.14em]',
  locked: 'type-outline',
  empty: 'type-outline opacity-45',
}

function nameFor(tile: Tile, status: TileStatus, t: (key: string) => string): string {
  if (status === 'opened' && tile.state === 'unlocked' && tile.track) return tile.track.artist
  if (status === 'today') return t('friend.openNow')
  if (status === 'missed') return t('friend.catchUp')
  if (status === 'empty') return t('friend.comingSoon')
  return t('friend.tba')
}

function Slot({ tile, status, size, isNext, now, onOpen }: { tile: Tile; status: TileStatus; size: Size; isNext: boolean; now: number; onOpen: (tile: Tile) => void }) {
  const { t } = useTranslation()
  const controls = useAnimationControls()
  const [peeking, setPeeking] = useState(false)

  const press = () => {
    if (status === 'locked') {
      void controls.start({ x: [0, -8, 8, -5, 5, 0], transition: { duration: 0.4 } })
      setPeeking(true)
      window.setTimeout(() => setPeeking(false), 1300)
      return
    }
    onOpen(tile)
  }

  return (
    <motion.button
      type="button"
      animate={controls}
      onClick={press}
      aria-label={t(`friend.tile.${status}`, { day: tile.day })}
      className={`group relative flex min-h-11 max-w-full items-start gap-1.5 py-1 text-left ${status === 'empty' ? 'cursor-default' : ''}`}
    >
      <span className="mt-[0.15em] text-[0.7rem] font-semibold tracking-[0.02em] text-mute tabular-nums">
        {String(tile.day).padStart(2, '0')}
      </span>
      <span
        className={`type-poster relative min-w-0 break-words transition-opacity duration-200 group-hover:opacity-75 ${NAME_SIZES[size]} ${NAME_STYLES[status]}`}
      >
        {nameFor(tile, status, t)}
        {status === 'today' && <span className="streak" aria-hidden="true" />}
      </span>
      {isNext && (
        <span className="mt-[0.35em] ml-1 shrink-0 text-xs font-medium text-body tabular-nums">
          <Countdown unlockAt={tile.unlock_at} now={now} />
        </span>
      )}
      <AnimatePresence>
        {peeking && (
          <motion.span
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute -top-7 left-4 z-10 rounded-full bg-white px-3 py-1 text-xs font-semibold whitespace-nowrap text-black"
            role="status"
          >
            {t('friend.noPeeking')}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

export function Lineup({ tiles, dayCount, startDate, slug, opened, now, nextDay, onOpen }: Props) {
  const { i18n } = useTranslation()
  const headliner = tiles.filter((tile) => tile.day === dayCount)
  const rest = tiles.filter((tile) => tile.day !== dayCount)

  return (
    <ol className="flex flex-wrap items-start gap-x-6 gap-y-3 sm:gap-x-9">
      {[...headliner, ...rest].map((tile) => {
        const size = tileSize(tile.day, dayCount, slug)
        const slot = (
          <Slot
            tile={tile}
            status={tileStatus(tile, opened, now)}
            size={size}
            isNext={tile.day === nextDay}
            now={now}
            onOpen={onOpen}
          />
        )
        return size === 'big' ? (
          <li key={tile.day} className="mb-3 flex w-full items-end justify-between gap-4 border-b border-rule pb-4">
            {slot}
            <span className="shrink-0 pb-2 text-right text-lg font-medium text-mute tabular-nums sm:text-2xl">
              {formatDay(addDays(startDate, tile.day - 1), i18n.language)}
            </span>
          </li>
        ) : (
          <li key={tile.day} className="max-w-full">
            {slot}
          </li>
        )
      })}
    </ol>
  )
}
