import { AnimatePresence, motion, useAnimationControls } from 'motion/react'
import { useLayoutEffect, useRef, useState, type ReactNode, type Ref } from 'react'
import { useTranslation } from 'react-i18next'
import type { Tile } from '../../shared/types'
import { addDays, formatDay } from '../creator/api'
import { Countdown } from './Countdown'
import { balanced, tileSize, tileStatus, type TileStatus } from './tiles'

type Props = {
  tiles: Tile[]
  dayCount: number
  startDate: string
  opened: Set<number>
  now: number
  nextDay: number | null
  onOpen: (tile: Tile) => void
}

type Billing = 'wide' | 'normal'

// One size per billing tier. A name wider than its slot shrinks inside it; the slot never moves.
const NAME_SIZES: Record<Billing, string> = {
  wide: 'text-[clamp(2.1rem,9.2vw,4.25rem)]',
  normal: 'text-[clamp(1.6rem,6.6vw,2.75rem)]',
}

const NAME_STYLES: Record<TileStatus, string> = {
  opened: 'text-ink',
  today: 'text-white',
  missed: 'text-pine',
  locked: 'type-outline',
  unbooked: 'type-outline opacity-45',
  empty: 'type-outline opacity-45',
}

const HEADLINER_STYLES: Record<TileStatus, string> = {
  opened: 'text-gold',
  today: 'text-gold',
  missed: 'text-pine',
  locked: 'type-outline-gold',
  unbooked: 'type-outline-gold opacity-45',
  empty: 'type-outline-gold opacity-45',
}

// Today's act wears a holly sticker; the negative margin keeps its padding out of the row height.
const STICKER = 'rounded-[0.1em] bg-holly px-[0.16em] py-[0.06em] -my-[0.06em]'

/** A name too long for one line is set on two lines at most this share of its tier's size, in the same height. */
const TWO_LINES = 0.46
/** The smallest share of its tier's size a name may shrink to before it is cut with an ellipsis. */
const FLOOR = 0.3
const HEADLINER_MAX_PX = 224
/** The headliner row is this share of its width tall, so its height never depends on the name. */
const HEADLINER_RATIO = 0.165
const NARROWEST = 76
const WIDEST = 125
const MAX_TRACKING_EM = 0.35

function nameFor(tile: Tile, status: TileStatus, t: (key: string) => string): string {
  if (status === 'opened' && tile.state === 'unlocked' && tile.track) return tile.track.artist
  if (status === 'today') return t('friend.openNow')
  if (status === 'missed') return t('friend.catchUp')
  if (status === 'empty' || status === 'unbooked') return t('friend.tbd')
  return t('friend.tba')
}

/**
 * Fits a name to its slot, which keeps its width and height whatever it bills: a name a little too
 * long shrinks on one line, a much longer one breaks onto two balanced lines in the same height.
 */
function useFitToSlot(text: string) {
  const slot = useRef<HTMLButtonElement>(null)
  const box = useRef<HTMLSpanElement>(null)
  const name = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const slotNode = slot.current
    if (!slotNode) return
    const fit = () => {
      const boxNode = box.current
      const nameNode = name.current
      if (!boxNode || !nameNode) return
      const style = nameNode.style
      style.fontSize = ''
      style.whiteSpace = ''
      boxNode.style.overflow = ''
      boxNode.style.textOverflow = ''
      const natural = nameNode.offsetWidth
      const available = boxNode.clientWidth
      if (available <= 0 || natural <= available + 0.5) return
      const base = Number.parseFloat(getComputedStyle(boxNode).fontSize)
      const oneLine = (base * available * 0.995) / natural
      let size = oneLine
      if (text.includes('\n')) {
        style.whiteSpace = 'pre-line'
        const twoLines = Math.min(base * TWO_LINES, (base * available * 0.995) / nameNode.offsetWidth)
        if (twoLines > oneLine) size = twoLines
        else style.whiteSpace = ''
      }
      style.fontSize = `${Math.max(size, base * FLOOR)}px`
      if (size < base * FLOOR) {
        boxNode.style.overflow = 'hidden'
        boxNode.style.textOverflow = 'ellipsis'
      }
    }
    fit()
    const observer = new ResizeObserver(fit)
    observer.observe(slotNode)
    void document.fonts.ready.then(fit)
    return () => observer.disconnect()
  }, [text])

  return { slot, box, name }
}

/**
 * Sets the headliner the way a poster sets its top act, in a row whose height follows its width
 * only: a short name widens its letters and then its tracking, a long one shrinks or breaks onto
 * two balanced lines.
 */
function useHeadliner(text: string) {
  const row = useRef<HTMLDivElement>(null)
  const box = useRef<HTMLSpanElement>(null)
  const name = useRef<HTMLSpanElement>(null)

  useLayoutEffect(() => {
    const rowNode = row.current
    if (!rowNode) return
    let lastWidth = 0
    const fit = (force: boolean) => {
      const boxNode = box.current
      const nameNode = name.current
      if (!boxNode || !nameNode) return
      const available = boxNode.clientWidth
      if (available <= 0 || (!force && available === lastWidth)) return
      lastWidth = available
      const cap = Math.min(HEADLINER_MAX_PX, available * HEADLINER_RATIO)
      boxNode.style.height = `${(cap * 0.9).toFixed(1)}px`
      const style = nameNode.style
      style.whiteSpace = 'nowrap'
      style.fontStretch = `${NARROWEST}%`
      style.letterSpacing = ''
      style.fontSize = '100px'
      const natural = nameNode.offsetWidth
      if (natural <= 0) return
      const oneLine = Math.min(cap, (100 * available) / natural)
      if (text.includes('\n')) {
        style.whiteSpace = 'pre-line'
        const twoLines = Math.min(cap / 2, (100 * available) / nameNode.offsetWidth)
        if (twoLines > oneLine) {
          style.fontSize = `${twoLines}px`
          return
        }
        style.whiteSpace = 'nowrap'
      }
      style.fontSize = `${oneLine}px`
      if (oneLine < cap) return
      // Capped in height, a short name still fills its row: wider letters first, then tracking.
      let low = NARROWEST
      let high = WIDEST
      for (let step = 0; step < 7; step++) {
        const middle = (low + high) / 2
        style.fontStretch = `${middle}%`
        if (nameNode.offsetWidth <= available) low = middle
        else high = middle
      }
      style.fontStretch = `${low}%`
      const gaps = Math.max(1, text.length)
      const tracking = Math.min(MAX_TRACKING_EM * cap, Math.max(0, (available - nameNode.offsetWidth) / gaps))
      style.letterSpacing = `${tracking}px`
    }
    fit(true)
    const observer = new ResizeObserver(() => fit(false))
    observer.observe(rowNode)
    void document.fonts.ready.then(() => fit(true))
    return () => observer.disconnect()
  }, [text])

  return { row, box, name }
}

type SlotProps = {
  tile: Tile
  status: TileStatus
  onOpen: (tile: Tile) => void
  slotRef?: Ref<HTMLButtonElement>
  after?: ReactNode
  children: ReactNode
}

/** A day on the poster: its number, its name, and what pressing it does. */
function Slot({ tile, status, onOpen, slotRef, after, children }: SlotProps) {
  const { t } = useTranslation()
  const controls = useAnimationControls()
  const [toast, setToast] = useState<string | null>(null)

  const press = () => {
    const message = status === 'locked' ? t('friend.noPeeking') : status === 'unbooked' || status === 'empty' ? t('friend.noSongYet') : null
    if (message) {
      void controls.start({ x: [0, -8, 8, -5, 5, 0], transition: { duration: 0.4 } })
      setToast(message)
      window.setTimeout(() => setToast(null), 1300)
      return
    }
    onOpen(tile)
  }

  return (
    <motion.button
      ref={slotRef}
      type="button"
      animate={controls}
      onClick={press}
      aria-label={t(`friend.tile.${status}`, { day: tile.day })}
      className={`group relative flex min-h-11 w-full items-start gap-1.5 py-1 text-left ${status === 'empty' || status === 'unbooked' ? 'cursor-default' : ''}`}
    >
      <span className="mt-[0.15em] shrink-0 text-[0.7rem] font-semibold tracking-[0.02em] text-mute tabular-nums">
        {String(tile.day).padStart(2, '0')}
      </span>
      {children}
      {after}
      <AnimatePresence>
        {toast && (
          <motion.span
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0 }}
            className="pointer-events-none absolute top-1/2 left-1/2 z-10 -translate-x-1/2 -translate-y-1/2 rounded-full bg-white px-3.5 py-1.5 text-sm font-semibold whitespace-nowrap text-black"
            role="status"
          >
            {toast}
          </motion.span>
        )}
      </AnimatePresence>
    </motion.button>
  )
}

function Act({ tile, status, billing, isNext, now, onOpen }: { tile: Tile; status: TileStatus; billing: Billing; isNext: boolean; now: number; onOpen: (tile: Tile) => void }) {
  const { t } = useTranslation()
  const label = balanced(nameFor(tile, status, t))
  // A name that changes while the poster is on screen (a reveal, a new day) settles in; the first paint does not.
  const [firstLabel] = useState(label)
  const { slot, box, name } = useFitToSlot(label)
  const today = status === 'today'

  return (
    <Slot
      tile={tile}
      status={status}
      onOpen={onOpen}
      slotRef={slot}
      after={
        isNext && (
          <span className="mt-[0.35em] ml-1 shrink-0 text-xs font-medium text-body tabular-nums">
            <Countdown unlockAt={tile.unlock_at} now={now} />
          </span>
        )
      }
    >
      <span ref={box} className={`type-poster block h-[0.9em] min-w-0 whitespace-nowrap ${NAME_SIZES[billing]} ${NAME_STYLES[status]}`}>
        <span
          key={label}
          ref={name}
          className={`relative inline-block w-max transition-opacity duration-200 group-hover:opacity-75 ${today ? STICKER : ''} ${label === firstLabel ? '' : 'name-in'}`}
        >
          {today && <span className="live-dot mr-[0.24em] size-[0.2em] align-[0.27em]" aria-hidden="true" />}
          {label}
          {today && <span className="spotlight" aria-hidden="true" />}
        </span>
      </span>
    </Slot>
  )
}

function Headliner({ tile, status, isNext, now, startDate, onOpen }: { tile: Tile; status: TileStatus; isNext: boolean; now: number; startDate: string; onOpen: (tile: Tile) => void }) {
  const { t, i18n } = useTranslation()
  const label = balanced(status === 'locked' || status === 'unbooked' || status === 'empty' ? t('friend.bigDrop') : nameFor(tile, status, t))
  const [firstLabel] = useState(label)
  const { row, box, name } = useHeadliner(label)

  return (
    <div ref={row} className="border-b border-rule pb-5">
      <Slot tile={tile} status={status} onOpen={onOpen}>
        <span ref={box} className={`type-poster flex min-w-0 flex-1 items-end ${HEADLINER_STYLES[status]}`}>
          <span
            key={label}
            ref={name}
            className={`relative inline-block w-max transition-opacity duration-200 group-hover:opacity-75 ${label === firstLabel ? '' : 'name-in'}`}
          >
            {label}
            {status === 'today' && <span className="spotlight" aria-hidden="true" />}
          </span>
        </span>
      </Slot>
      <p className="mt-2 flex flex-wrap gap-x-3 pl-6 text-base font-medium text-mute tabular-nums sm:text-lg">
        <span>{formatDay(addDays(startDate, tile.day - 1), i18n.language)}</span>
        {isNext && (
          <span className="text-body">
            <Countdown unlockAt={tile.unlock_at} now={now} />
          </span>
        )}
      </p>
    </div>
  )
}

export function Lineup({ tiles, dayCount, startDate, opened, now, nextDay, onOpen }: Props) {
  const headliner = tiles.find((tile) => tile.day === dayCount)
  const acts = tiles.filter((tile) => tile.day !== dayCount)
  const billed = acts.filter((tile) => tileSize(tile.day, dayCount) === 'wide')
  const rest = acts.filter((tile) => tileSize(tile.day, dayCount) === 'normal')
  const act = (tile: Tile, billing: Billing) => (
    <li key={tile.day} className="min-w-0">
      <Act tile={tile} status={tileStatus(tile, opened, now)} billing={billing} isNext={tile.day === nextDay} now={now} onOpen={onOpen} />
    </li>
  )

  return (
    <div>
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
      {billed.length > 0 && (
        <ol className="grid grid-cols-3 gap-x-5 gap-y-2 border-b border-rule py-5 sm:gap-x-9">{billed.map((tile) => act(tile, 'wide'))}</ol>
      )}
      {rest.length > 0 && (
        <ol className="grid grid-cols-2 gap-x-5 gap-y-3 pt-6 sm:gap-x-9 md:grid-cols-3 xl:grid-cols-4">{rest.map((tile) => act(tile, 'normal'))}</ol>
      )}
    </div>
  )
}
