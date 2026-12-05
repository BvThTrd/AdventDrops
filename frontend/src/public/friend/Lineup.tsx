import { AnimatePresence, motion, useAnimationControls } from 'motion/react'
import { Fragment, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { Tile } from '../../shared/types'
import { addDays, formatDay } from '../creator/api'
import { Countdown } from './Countdown'
import { balanced, tileSize, tileStatus, type Billing as TileBilling, type TileStatus } from './tiles'

type Props = {
  tiles: Tile[]
  dayCount: number
  startDate: string
  opened: Set<number>
  now: number
  nextDay: number | null
  /** In order: day 1 at the bottom, climbing tier by tier to the big drop on top. */
  climbing: boolean
  onOpen: (tile: Tile) => void
}

type Billing = Exclude<TileBilling, 'big'>

const NAME_SIZES: Record<Billing, string> = {
  wide: 'text-[clamp(2.1rem,9.2vw,4.25rem)]',
  mid: 'text-[clamp(1.85rem,7.8vw,3.4rem)]',
  normal: 'text-[clamp(1.6rem,6.6vw,2.75rem)]',
}

function billingOf(day: number, dayCount: number): Billing {
  const size = tileSize(day, dayCount)
  return size === 'big' ? 'wide' : size
}

const NAME_STYLES: Record<TileStatus, string> = {
  opened: 'text-ink',
  today: 'text-gold',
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

const HEADLINER_MAX_PX = 224
/** The headliner row is this share of its width tall, so its height never depends on the name. */
const HEADLINER_RATIO = 0.165
const NARROWEST = 76
const WIDEST = 125
const MAX_TRACKING_EM = 0.35
// Unlocked days are judged as if nothing were opened, to know what their slot says until it is.
const NOT_OPENED = new Set<number>()

function nameFor(tile: Tile, status: TileStatus, t: (key: string) => string): string {
  if (status === 'opened' && tile.state === 'unlocked' && tile.track) return tile.track.artist
  if (status === 'today') return t('friend.openNow')
  if (status === 'missed') return t('friend.catchUp')
  if (status === 'empty' || status === 'unbooked') return t('friend.tbd')
  return t('friend.tba')
}

/** Widens one line of poster type to fill a width: wider letters first, then tracking up to a cap. */
function stretchTo(node: HTMLElement, available: number, size: number, trackingEm: number, characters: number) {
  let low = NARROWEST
  let high = WIDEST
  for (let step = 0; step < 7; step++) {
    const middle = (low + high) / 2
    node.style.fontStretch = `${middle}%`
    if (node.offsetWidth <= available) low = middle
    else high = middle
  }
  node.style.fontStretch = `${low}%`
  const room = available - node.offsetWidth
  node.style.letterSpacing = `${Math.min(trackingEm * size, Math.max(0, room / Math.max(1, characters)))}px`
}

/**
 * Sets the headliner the way a poster sets its top act, in a row whose height follows its width
 * only: a short name widens its letters and then its tracking, a long one shrinks or breaks onto
 * two balanced lines.
 */
function useHeadliner(text: string) {
  const row = useRef<HTMLLIElement>(null)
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
      // Capped in height, a short name still fills its row.
      stretchTo(nameNode, available, cap, MAX_TRACKING_EM, text.length)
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
  fill?: boolean
  after?: ReactNode
  children: ReactNode
}

/** A day on the poster: its number, its name, and what pressing it does. */
function Slot({ tile, status, onOpen, fill = false, after, children }: SlotProps) {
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
      type="button"
      animate={controls}
      onClick={press}
      aria-label={t(`friend.tile.${status}`, { day: tile.day })}
      className={`group relative flex min-h-11 items-start gap-1.5 py-1 text-left ${fill ? 'w-full' : 'max-w-full'} ${status === 'empty' || status === 'unbooked' ? 'cursor-default' : ''}`}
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
  // Once out, a day knows its artist. The name and what the slot says until it is opened (Out now,
  // Catch up) share one cell, so the slot is as wide as the wider of the two: opening the day swaps
  // what shows inside it and moves nothing around it.
  const artist = tile.state === 'unlocked' && tile.track ? tile.track.artist : null
  const shown = status === 'opened'
  const label = nameFor(tile, status, t)
  const standIn = artist === null ? null : nameFor(tile, tileStatus(tile, NOT_OPENED, now), t)
  // Names and labels that change while the poster is on screen settle in; the first paint does not animate.
  const [openedAtFirst] = useState(shown)
  const [firstLabel] = useState(label)
  const settle = (text: string) => (text === firstLabel ? '' : 'name-in')
  const cell = 'col-start-1 row-start-1'

  return (
    <Slot
      tile={tile}
      status={status}
      onOpen={onOpen}
      after={
        isNext && (
          <span className="mt-[0.35em] ml-1 shrink-0 text-xs font-medium text-body tabular-nums">
            <Countdown unlockAt={tile.unlock_at} now={now} />
          </span>
        )
      }
    >
      <span className={`type-poster grid min-w-0 transition-opacity duration-200 group-hover:opacity-75 ${NAME_SIZES[billing]} ${NAME_STYLES[status]}`}>
        {artist === null || standIn === null ? (
          <span key={label} className={`${cell} break-words ${settle(label)}`}>
            {label}
          </span>
        ) : (
          <>
            <span className={`${cell} break-words ${shown ? (openedAtFirst ? '' : 'name-in') : 'invisible'}`} aria-hidden={!shown}>
              {artist}
            </span>
            {/* Revealed on this page, the stand-in stays as an invisible spacer: the name lands in place. */}
            {(!shown || !openedAtFirst) && (
              <span key={standIn} className={`${cell} relative w-max ${shown ? 'invisible' : settle(standIn)}`} aria-hidden={shown}>
                {status === 'today' && <span className="live-dot drop-dot mr-[0.22em] size-[0.2em] align-[0.27em]" aria-hidden="true" />}
                <span className={status === 'today' ? 'drop-glow' : ''}>{standIn}</span>
                {status === 'today' && <span className="spotlight" aria-hidden="true" />}
              </span>
            )}
          </>
        )}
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
    <li ref={row} className="mb-3 w-full border-b border-rule pb-5">
      <Slot tile={tile} status={status} onOpen={onOpen} fill>
        <span ref={box} className={`type-poster flex min-w-0 flex-1 items-end ${HEADLINER_STYLES[status]}`}>
          <span
            key={label}
            ref={name}
            className={`relative inline-block w-max transition-opacity duration-200 group-hover:opacity-75 ${label === firstLabel ? '' : 'name-in'}`}
          >
            <span className={status === 'today' ? 'drop-glow' : ''}>{label}</span>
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
    </li>
  )
}

export function Lineup({ tiles, dayCount, startDate, opened, now, nextDay, climbing, onOpen }: Props) {
  const headliner = tiles.find((tile) => tile.day === dayCount)
  const rest = tiles.filter((tile) => tile.day !== dayCount)

  return (
    // Names of every size stand on one line, as on a printed bill.
    <ol className="flex flex-wrap items-end gap-x-6 gap-y-3 sm:gap-x-9">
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
      {rest.map((tile, index) => {
        const billing = billingOf(tile.day, dayCount)
        const above = rest[index - 1]
        // Climbing, each tier starts its own line, so the acts grow line by line up to the big drop.
        const newTier = climbing && above !== undefined && billingOf(above.day, dayCount) !== billing
        return (
          <Fragment key={tile.day}>
            {newTier && <li aria-hidden="true" className="h-0 basis-full" />}
            <li className="max-w-full">
              <Act tile={tile} status={tileStatus(tile, opened, now)} billing={billing} isNext={tile.day === nextDay} now={now} onOpen={onOpen} />
            </li>
          </Fragment>
        )
      })}
    </ol>
  )
}
