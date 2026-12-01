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
import { DOT, PLATFORMS } from '../../shared/platforms'
import type { Track } from '../../shared/types'
import { GripIcon, MusicIcon, PinIcon } from '../../shared/ui/icons'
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

function Cover({ track }: { track: Track }) {
  return track.artwork_url ? (
    <img src={track.artwork_url} alt="" className="size-11 shrink-0 rounded-lg object-cover" loading="lazy" />
  ) : (
    <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-white/5 text-mute">
      <MusicIcon />
    </span>
  )
}

function TrackChip({ track, onOpen }: { track: Track; onOpen: (track: Track) => void }) {
  const { t } = useTranslation()
  const { attributes, listeners, setNodeRef, transform, isDragging } = useDraggable({ id: `track-${track.id}` })
  const found = PLATFORMS.filter((platform) => track.links[platform.key]?.badge !== 'search' && track.links[platform.key])
  return (
    <div
      ref={setNodeRef}
      style={transform ? { transform: `translate3d(${transform.x}px, ${transform.y}px, 0)` } : undefined}
      className={`relative flex items-center gap-2 rounded-xl bg-night-700/80 p-2 ${isDragging ? 'z-20 shadow-2xl ring-2 ring-gold' : ''}`}
    >
      <button
        type="button"
        className="cursor-grab touch-none rounded p-1 text-mute hover:text-ink"
        aria-label={t('studio.board.drag', { title: track.title })}
        {...listeners}
        {...attributes}
      >
        <GripIcon size={16} />
      </button>
      <button type="button" onClick={() => onOpen(track)} className="flex min-w-0 flex-1 items-center gap-2 text-left">
        <Cover track={track} />
        <span className="min-w-0">
          <span className="block truncate text-sm font-semibold">{track.title}</span>
          <span className="block truncate text-xs text-mute">{track.artist}</span>
          <span className="mt-1 flex gap-1" aria-label={t('studio.board.found', { count: found.length })}>
            {found.map((platform) => (
              <span key={platform.key} className="size-1.5 rounded-full" style={{ backgroundColor: platform.color }} title={platform.label} />
            ))}
          </span>
        </span>
      </button>
      {track.pinned && <PinIcon size={14} className="absolute right-2 top-2 text-gold" aria-label={t('studio.track.pinned')} />}
    </div>
  )
}

function DaySlot({ day, label, open, children }: { day: number; label: string; open: boolean; children: ReactNode }) {
  const { t } = useTranslation()
  const { setNodeRef, isOver } = useDroppable({ id: `day-${day}` })
  return (
    <li ref={setNodeRef} className={`rounded-2xl border p-2 transition ${isOver ? 'border-gold bg-gold/10' : 'border-white/10 bg-white/[0.03]'}`}>
      <div className="mb-1.5 flex items-center justify-between px-1 text-xs">
        <span className="font-display font-semibold text-ink/90">{t('studio.board.day', { day })}</span>
        <span className="text-mute">
          {label}
          {open && <span className="ml-1 text-gold">{DOT} {t('studio.board.open')}</span>}
        </span>
      </div>
      {children ?? <div className="flex h-15 items-center justify-center rounded-xl border border-dashed border-white/10 text-xs text-mute">{t('studio.board.empty')}</div>}
    </li>
  )
}

function Tray({ children, empty }: { children: ReactNode; empty: boolean }) {
  const { t } = useTranslation()
  const { setNodeRef, isOver } = useDroppable({ id: TRAY })
  return (
    <section ref={setNodeRef} className={`mt-6 rounded-3xl border p-4 ${isOver ? 'border-gold bg-gold/10' : 'border-white/10'}`}>
      <h3 className="font-display text-sm font-semibold">{t('studio.board.tray')}</h3>
      <p className="text-xs text-mute">{t('studio.board.trayHint')}</p>
      <div className="mt-3 grid gap-2 sm:grid-cols-2">{empty ? <p className="text-sm text-mute">{t('studio.board.trayEmpty')}</p> : children}</div>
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
      <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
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
