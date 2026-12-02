import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Track } from '../../shared/types'
import { errorText } from '../errorText'
import { creatorApi } from './api'
import { splitLinks } from './board'

type Item = { url: string; status: 'waiting' | 'working' | 'done' | 'failed'; detail?: string }
const PARALLEL_LOOKUPS = 2

const STATUS_COLOR: Record<Item['status'], string> = {
  waiting: 'text-faint',
  working: 'text-mute',
  done: 'text-ink',
  failed: 'text-alert',
}

export function PasteBox({ calendarId, onAdded }: { calendarId: number; onAdded: (track: Track) => void }) {
  const { t } = useTranslation()
  const [text, setText] = useState('')
  const [items, setItems] = useState<Item[]>([])
  const busy = items.some((item) => item.status === 'waiting' || item.status === 'working')

  const update = (index: number, change: Partial<Item>) =>
    setItems((current) => current.map((item, position) => (position === index ? { ...item, ...change } : item)))

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    const urls = splitLinks(text)
    if (urls.length === 0) return
    setText('')
    setItems(urls.map((url) => ({ url, status: 'waiting' })))
    let next = 0
    const worker = async () => {
      while (next < urls.length) {
        const index = next++
        const url = urls[index] ?? ''
        update(index, { status: 'working' })
        try {
          const track = await creatorApi.addTrack(calendarId, url)
          onAdded(track)
          update(index, { status: 'done', detail: `${track.artist} - ${track.title}` })
        } catch (caught) {
          update(index, { status: 'failed', detail: errorText(caught, t) })
        }
      }
    }
    await Promise.all(Array.from({ length: PARALLEL_LOOKUPS }, worker))
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <label htmlFor="paste-links" className="text-xl font-semibold tracking-[-0.02em] text-ink">
        {t('studio.paste.title')}
      </label>
      <p className="mt-1.5 text-sm text-mute">{t('studio.paste.hint')}</p>
      <textarea
        id="paste-links"
        className="field mt-4 min-h-28 leading-relaxed sm:text-[0.85rem]"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="https://open.spotify.com/track/..."
        spellCheck={false}
      />
      <button type="submit" className="btn-primary mt-3 w-full sm:w-auto" disabled={busy || splitLinks(text).length === 0}>
        {/* Both labels share one cell, so the button keeps the width of the longer one. */}
        <span className="grid justify-items-center">
          <span className={`col-start-1 row-start-1 ${busy ? 'invisible' : ''}`}>{t('studio.paste.submit')}</span>
          <span className={`col-start-1 row-start-1 ${busy ? '' : 'invisible'}`}>{t('studio.paste.working')}</span>
        </span>
      </button>
      {items.length > 0 && (
        <ul className="mt-5 border-t border-rule text-sm" aria-live="polite">
          {items.map((item) => (
            <li key={item.url} className="flex gap-3 border-b border-rule py-2">
              <span className={`w-[5.5rem] shrink-0 font-semibold whitespace-nowrap ${STATUS_COLOR[item.status]}`}>{t(`studio.paste.status.${item.status}`)}</span>
              <span className="min-w-0 truncate text-body">{item.detail ?? item.url}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
