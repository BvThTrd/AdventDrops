import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { PLATFORMS } from '../../shared/platforms'
import type { Track } from '../../shared/types'
import { GripIcon, PinIcon } from '../../shared/ui/icons'
import { addDays, formatDay } from './api'
import { TRAY } from './board'

type Props = {
  tracks: Track[]
  dayCount: number
  startDate: string
  openDays: Set<number>
  onMove: (trackId: number, target: number | typeof TRAY) => void
  onOpen: (track: Track) => void
}

const LINK_MARKS = {
  exact: 'h-0.5 bg-white',
  matched: 'h-px bg-white/70',
  search: 'h-px border-t border-dashed border-white/40',
  none: 'h-px bg-white/12',
} as const

function Cover({ track }: { track: Track }) {
  return track.artwork_url ? (
    <img src={track.artwork_url} alt="" className="size-12 shrink-0 rounded-[3px] object-cover" loading="lazy" />
  ) : (
    <span className="size-12 shrink-0 rounded-[3px] border border-rule" aria-hidden="true" />
  )
}

function TrackChip({ track, onOpen }: { track: Track; onOpen: (track: Track) => void }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `track-${track.id}` })
  const found = PLATFORMS.filter((platform) => track.links[platform.key] && track.links[platform.key]?.badge !== 'search')
  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={`relative flex items-center gap-1 rounded-lg ${isDragging ? 'z-20 bg-panel shadow-[0_18px_40px_-12px_rgb(0_0_0/0.9)] outline outline-white/70' : ''}`}
    >
      <button
        type="button"
        className="flex size-11 shrink-0 cursor-grab touch-none items-center justify-center rounded-lg text-faint transition hover:text-ink"
        aria-label={t('studio.board.drag', { title: track.title })}
        {...listeners}
        {...attributes}
      >
        <GripIcon size={16} />
      </button>
      <button type="button" onClick={() => onOpen(track)} className="group flex min-w-0 flex-1 items-center gap-3 py-1 pr-2 text-left">
        <Cover track={track} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-semibold tracking-[-0.01em] text-ink group-hover:underline group-hover:decoration-white/40 group-hover:underline-offset-4">
            {track.title}
          </span>
          <span className="block truncate text-sm text-mute">{track.artist}</span>
          <span className="sr-only">{t('studio.board.found', { count: found.length })}</span>
          <span className="mt-1.5 flex items-center gap-1" aria-hidden="true" title={t('studio.board.found', { count: found.length })}>
            {PLATFORMS.map((platform) => (
              <span key={platform.key} className={`w-3 ${LINK_MARKS[track.links[platform.key]?.badge ?? 'none']}`} />
            ))}
          </span>
        </span>
        {track.pinned && <PinIcon size={15} className="shrink-0 text-ink" aria-label={t('studio.track.pinned')} />}
      </button>
    </div>
  )
}

function DaySlot({ day, label, open, children }: { day: number; label: string; open: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  const { setNodeRef, isOver } = useDroppable({ id: `day-${day}` })
  return (
    <li
      ref={setNodeRef}
      className={`grid grid-cols-[4.25rem_minmax(0,1fr)] items-center gap-2 border-b border-rule py-2 transition-colors ${isOver ? 'bg-white/[0.07]' : ''}`}
    >
      <div className="pl-1">
        <span className="block text-sm font-semibold text-ink">{t('studio.board.day', { day })}</span>
        <span className="block text-xs text-mute tabular-nums">{label}</span>
        {open && <span className="block text-xs font-semibold text-caution">{t('studio.board.open')}</span>}
      </div>
      {children ?? (
        <div className="flex min-h-14 items-center rounded-lg border border-dashed border-white/18 px-4 text-sm text-faint">
          {t('studio.board.empty')}
        </div>
      )}
    </li>
  )
}

function Tray({ children, empty }: { children: ReactNode; empty: boolean }) {
  const { t } = useTranslation()
  const { setNodeRef, isOver } = useDroppable({ id: TRAY })
  return (
    <section
      ref={setNodeRef}
      className={`mt-8 rounded-xl border border-dashed p-4 transition-colors ${isOver ? 'border-white/70 bg-white/[0.06]' : 'border-white/22'}`}
    >
      <h3 className="font-semibold text-ink">{t('studio.board.tray')}</h3>
      <p className="mt-0.5 text-sm text-mute">{t('studio.board.trayHint')}</p>
      <div className="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-2">{empty ? <p className="text-sm text-faint">{t('studio.board.trayEmpty')}</p> : children}</div>
    </section>
  )
}

export function DayBoard({ tracks, dayCount, startDate, openDays, onMove, onOpen }: Props) {
  const { i18n } = useTranslation()
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 6 } }), useSensor(KeyboardSensor))
  const byDay = new Map(tracks.filter((track) => track.day !== null).map((track) => [track.day, track]))
  const unplaced = tracks.filter((track) => track.day === null)

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over) return
    const trackId = Number(String(active.id).replace('track-', ''))
    const target = over.id === TRAY ? TRAY : Number(String(over.id).replace('day-', ''))
    const current = tracks.find((track) => track.id === trackId)
    if (current && (target === TRAY ? current.day !== null : current.day !== target)) onMove(trackId, target)
  }

  return (
    <DndContext sensors={sensors} onDragEnd={onDragEnd}>
      <ol className="border-t border-rule">
        {Array.from({ length: dayCount }, (_, index) => index + 1).map((day) => {
          const track = byDay.get(day)
          return (
            <DaySlot key={day} day={day} label={formatDay(addDays(startDate, day - 1), i18n.language)} open={openDays.has(day)}>
              {track ? <TrackChip track={track} onOpen={onOpen} /> : null}
            </DaySlot>
          )
        })}
      </ol>
      <Tray empty={unplaced.length === 0}>
        {unplaced.map((track) => (
          <TrackChip key={track.id} track={track} onOpen={onOpen} />
        ))}
      </Tray>
    </DndContext>
  )
}
