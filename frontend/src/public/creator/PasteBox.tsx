import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import type { Track } from '../../shared/types'
import { errorText } from '../errorText'
import { creatorApi } from './api'
import { splitLinks } from './board'

type Item = { url: string; status: 'waiting' | 'working' | 'done' | 'failed'; detail?: string }
const PARALLEL_LOOKUPS = 2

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
    <form onSubmit={(event) => void submit(event)} className="glass rounded-3xl p-5">
      <label htmlFor="paste-links" className="font-display font-semibold">
        {t('studio.paste.title')}
      </label>
      <p className="mt-1 text-sm text-mute">{t('studio.paste.hint')}</p>
      <textarea
        id="paste-links"
        className="field mt-3 min-h-24 font-mono text-xs"
        value={text}
        onChange={(event) => setText(event.target.value)}
        placeholder="https://open.spotify.com/track/..."
        spellCheck={false}
      />
      <button type="submit" className="btn-primary mt-3 w-full sm:w-auto" disabled={busy || splitLinks(text).length === 0}>
        {busy ? t('studio.paste.working') : t('studio.paste.submit')}
      </button>
      {items.length > 0 && (
        <ul className="mt-4 space-y-1 text-sm" aria-live="polite">
          {items.map((item) => (
            <li key={item.url} className="flex gap-2">
              <span
                className={
                  item.status === 'done' ? 'text-mint' : item.status === 'failed' ? 'text-neon' : 'text-mute'
                }
              >
                {t(`studio.paste.status.${item.status}`)}
              </span>
              <span className="min-w-0 truncate text-ink/80">{item.detail ?? item.url}</span>
            </li>
          ))}
        </ul>
      )}
    </form>
  )
}
