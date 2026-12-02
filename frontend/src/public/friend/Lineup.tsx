import { AnimatePresence, motion, useAnimationControls } from 'motion/react'
import { useLayoutEffect, useRef, useState, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import type { Tile } from '../../shared/types'
import { addDays, formatDay } from '../creator/api'
import { Countdown } from './Countdown'
import { tileSize, tileStatus, type TileStatus } from './tiles'

type Props = {
  tiles: Tile[]
  dayCount: number
  startDate: string
  opened: Set<number>
  now: number
  nextDay: number | null
  onOpen: (tile: Tile) => void
}

type Size = ReturnType<typeof tileSize>

const NAME_SIZES: Record<Size, string> = {
  big: 'text-[clamp(4rem,30vw,14rem)]',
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

const HEADLINER_MAX_PX = 224

function nameFor(tile: Tile, status: TileStatus, t: (key: string) => string): string {
  if (status === 'opened' && tile.state === 'unlocked' && tile.track) return tile.track.artist
  if (status === 'today') return t('friend.openNow')
  if (status === 'missed') return t('friend.catchUp')
  if (status === 'empty') return t('friend.comingSoon')
  return t('friend.tba')
}

/** Sizes the headliner name to the width of its row, the way a poster sets its top act. */
function useFitToRow(text: string, enabled: boolean) {
  const row = useRef<HTMLLIElement>(null)
  const name = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const rowNode = row.current
    const nameNode = name.current
    if (!enabled || !rowNode || !nameNode) return
    let lastWidth = 0
    const fit = () => {
      const available = rowNode.clientWidth - 32
      if (available <= 0 || available === lastWidth) return
      lastWidth = available
      nameNode.style.fontSize = '100px'
      const natural = nameNode.scrollWidth
      if (natural > 0) nameNode.style.fontSize = `${Math.min(HEADLINER_MAX_PX, (100 * available) / natural)}px`
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(rowNode)
    void document.fonts.ready.then(() => {
      lastWidth = 0
      fit()
    })
    return () => observer.disconnect()
  }, [text, enabled])

  return { row, name }
}

function Slot({ tile, status, size, isNext, now, onOpen, nameRef }: { tile: Tile; status: TileStatus; size: Size; isNext: boolean; now: number; onOpen: (tile: Tile) => void; nameRef?: Ref<HTMLSpanElement> }) {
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
        ref={nameRef}
        className={`type-poster relative min-w-0 transition-opacity duration-200 group-hover:opacity-75 ${NAME_SIZES[size]} ${NAME_STYLES[status]} ${
          size === 'big' ? 'whitespace-nowrap' : 'break-words'
        }`}
      >
        {nameFor(tile, status, t)}
        {status === 'today' && <span className="spotlight" aria-hidden="true" />}
      </span>
      {isNext && size !== 'big' && (
        <span className="mt-[0.35em] ml-1 shrink-0 text-xs font-medium text-body tabular-nums">
          <Countdown unlockAt={tile.unlock_at} now={now} />
        </span>
      )}
      <AnimatePresence>
        {peeking && (
          <motion.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-black"
            role="status"
          >
            {t('friend.noPeeking')}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

function Headliner({ tile, status, isNext, now, startDate, onOpen }: { tile: Tile; status: TileStatus; isNext: boolean; now: number; startDate: string; onOpen: (tile: Tile) => void }) {
  const { t, i18n } = useTranslation()
  const { row, name } = useFitToRow(nameFor(tile, status, t), true)
  return (
    <li ref={row} className="mb-3 w-full border-b border-rule pb-5">
      <Slot tile={tile} status={status} size="big" isNext={isNext} now={now} onOpen={onOpen} nameRef={name} />
      <p className="mt-2 flex flex-wrap gap-x-3 pl-6 text-base font-medium text-mute tabular-nums sm:text-lg">
        <span>{formatDay(addDays(startDate, tile.day - 1), i18n.language)}</span>
        {isNext && (
          <span className="text-body">
            <Countdown unlockAt={tile.unlock_at} now={now} />
          </span>
        )}
      </p>
    </li>
  )
}

export function Lineup({ tiles, dayCount, startDate, opened, now, nextDay, onOpen }: Props) {
  const headliner = tiles.find((tile) => tile.day === dayCount)
  const rest = tiles.filter((tile) => tile.day !== dayCount)

  return (
    <ol className="flex flex-wrap items-start gap-x-6 gap-y-3 sm:gap-x-9">
      {headliner && (
        <Headliner
          tile={headliner}
          status={tileStatus(headliner, opened, now)}
          isNext={headliner.day === nextDay}
          now={now}
          startDate={startDate}
          onOpen={onOpen}
        />
      )}
      {rest.map((tile) => (
        <li key={tile.day} className="max-w-full">
          <Slot
            tile={tile}
            status={tileStatus(tile, opened, now)}
            size={tileSize(tile.day, dayCount)}
            isNext={tile.day === nextDay}
            now={now}
            onOpen={onOpen}
          />
        </li>
      ))}
    </ol>
  )
}
