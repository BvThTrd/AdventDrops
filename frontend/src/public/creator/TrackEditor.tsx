import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { BADGE_STYLES, PLATFORMS } from '../../shared/platforms'
import type { PlatformKey, Track } from '../../shared/types'
import { ExternalIcon, TrashIcon } from '../../shared/ui/icons'
import { Modal } from '../../shared/ui/Modal'
import { errorText } from '../errorText'
import { creatorApi, type TrackChanges } from './api'
import { TRAY } from './board'

type Props = {
  calendarId: number
  track: Track
  dayCount: number
  onClose: () => void
  onSaved: (track: Track) => void
  onDelete: (trackId: number) => void
  onMove: (trackId: number, target: number | typeof TRAY) => void
}

export function TrackEditor({ calendarId, track, dayCount, onClose, onSaved, onDelete, onMove }: Props) {
  const { t } = useTranslation()
  const [title, setTitle] = useState(track.title)
  const [artist, setArtist] = useState(track.artist)
  const [note, setNote] = useState(track.note)
  const [pinned, setPinned] = useState(track.pinned)
  const [links, setLinks] = useState<Partial<Record<PlatformKey, string>>>({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)

  const save = async () => {
    const changes: TrackChanges = {}
    if (title.trim() !== track.title) changes.title = title
    if (artist.trim() !== track.artist) changes.artist = artist
    if (note !== track.note) changes.note = note
    if (pinned !== track.pinned) changes.pinned = pinned
    if (Object.keys(links).length > 0) changes.links = links
    if (Object.keys(changes).length === 0) return onClose()
    setBusy(true)
    setError(null)
    try {
      onSaved(await creatorApi.updateTrack(calendarId, track.id, changes))
      onClose()
    } catch (caught) {
      setError(errorText(caught, t))
      setBusy(false)
    }
  }

  return (
    <Modal title={t('studio.track.title')} closeLabel={t('common.close')} onClose={onClose}>
      <div className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm text-mute">
            {t('studio.track.song')}
            <input className="field mt-1" value={title} maxLength={200} onChange={(e) => setTitle(e.target.value)} />
          </label>
          <label className="block text-sm text-mute">
            {t('studio.track.artist')}
            <input className="field mt-1" value={artist} maxLength={200} onChange={(e) => setArtist(e.target.value)} />
          </label>
        </div>
        <label className="block text-sm text-mute">
          {t('studio.track.note')}
          <textarea className="field mt-1 min-h-20" value={note} maxLength={280} onChange={(e) => setNote(e.target.value)} placeholder={t('studio.track.notePlaceholder')} />
        </label>
        <div className="flex flex-wrap items-center gap-4">
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={pinned} onChange={(e) => setPinned(e.target.checked)} className="size-4 accent-gold" />
            {t('studio.track.pin')}
          </label>
          <label className="flex items-center gap-2 text-sm text-mute">
            {t('studio.track.moveTo')}
            <select
              className="field w-auto py-1.5"
              value={track.day ?? TRAY}
              onChange={(e) => {
                onMove(track.id, e.target.value === TRAY ? TRAY : Number(e.target.value))
                onClose()
              }}
            >
              <option value={TRAY}>{t('studio.board.tray')}</option>
              {Array.from({ length: dayCount }, (_, index) => index + 1).map((day) => (
                <option key={day} value={day}>
                  {t('studio.board.day', { day })}
                </option>
              ))}
            </select>
          </label>
        </div>
        <section>
          <h3 className="text-sm font-semibold">{t('studio.track.links')}</h3>
          <p className="text-xs text-mute">{t('studio.track.linksHint')}</p>
          <ul className="mt-2 space-y-2">
            {PLATFORMS.map((platform) => {
              const link = track.links[platform.key]
              return (
                <li key={platform.key} className="flex items-center gap-2">
                  <span className="w-28 shrink-0 text-xs">{platform.label}</span>
                  {link && (
                    <span className={`shrink-0 rounded-full border px-2 py-0.5 text-[10px] ${BADGE_STYLES[link.badge]}`}>
                      {t(`badges.${link.badge}`)}
                    </span>
                  )}
                  <input
                    className="field min-w-0 py-1.5 text-xs"
                    placeholder={link?.badge === 'search' ? t('studio.track.pasteExact') : link?.url}
                    value={links[platform.key] ?? ''}
                    onChange={(e) => setLinks((current) => ({ ...current, [platform.key]: e.target.value }))}
                    aria-label={t('studio.track.linkFor', { platform: platform.label })}
                  />
                  {link && (
                    <a href={link.url} target="_blank" rel="noopener noreferrer" className="shrink-0 text-mute hover:text-ink" aria-label={t('studio.track.openOn', { platform: platform.label })}>
                      <ExternalIcon size={16} />
                    </a>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
        {error && (
          <p className="text-sm text-neon" role="alert">
            {error}
          </p>
        )}
        <div className="flex flex-wrap justify-between gap-3">
          <button
            type="button"
            className={`btn-ghost ${confirmDelete ? 'border-neon text-neon' : ''}`}
            onClick={() => {
              if (!confirmDelete) return setConfirmDelete(true)
              onDelete(track.id)
              onClose()
            }}
          >
            <TrashIcon size={16} />
            {confirmDelete ? t('common.confirmDelete') : t('common.delete')}
          </button>
          <button type="button" className="btn-primary" disabled={busy} onClick={() => void save()}>
            {t('common.save')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
