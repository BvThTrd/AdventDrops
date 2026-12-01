import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api, ApiError } from '../../shared/api'
import type { FriendCalendar, PlatformKey, Tile, UnlockedTile } from '../../shared/types'
import { Modal } from '../../shared/ui/Modal'
import { browserTimezone, creatorApi, formatDay } from '../creator/api'
import { errorText } from '../errorText'
import { Layout } from '../Layout'
import { IntroCard } from './IntroCard'
import { MyDrops } from './MyDrops'
import { PlatformPicker } from './PlatformPicker'
import { ReportDialog } from './ReportDialog'
import { RevealOverlay } from './RevealOverlay'
import { loadIntroSeen, loadOpened, loadPlatform, saveIntroSeen, saveOpened, savePlatform } from './storage'
import { TileGrid } from './TileGrid'
import { nextUnlock, tileOrder } from './tiles'

type Props = { slug?: string; preview?: { calendarId: number; asOf: string } }
const MAX_TIMER_MS = 2 ** 31 - 1

export function FriendView({ slug, preview }: Props) {
  const { t, i18n } = useTranslation()
  const isPreview = preview !== undefined
  const [calendar, setCalendar] = useState<FriendCalendar | null>(null)
  const [unavailable, setUnavailable] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [offset, setOffset] = useState(0)
  const [clock, setClock] = useState(() => Date.now())
  const [version, setVersion] = useState(0)
  const [opened, setOpened] = useState<Set<number>>(() => (slug ? loadOpened(slug) : new Set()))
  const [introSeen, setIntroSeen] = useState(() => (slug ? loadIntroSeen(slug) : true))
  const [platform, setPlatform] = useState<PlatformKey | null>(() => loadPlatform())
  const [tab, setTab] = useState<'grid' | 'drops'>('grid')
  const [reveal, setReveal] = useState<{ tile: UnlockedTile; animate: boolean } | null>(null)
  const [picking, setPicking] = useState(false)
  const [reporting, setReporting] = useState(false)
  const previewId = preview?.calendarId
  const previewDate = preview?.asOf

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const zone = browserTimezone()
        const data =
          previewId !== undefined && previewDate
            ? await creatorApi.preview(previewId, previewDate, zone)
            : await api<FriendCalendar>(`/c/${slug}?tz=${encodeURIComponent(zone)}`)
        if (cancelled) return
        setCalendar(data)
        setOffset(Date.parse(data.server_now) - Date.now())
      } catch (caught) {
        if (cancelled) return
        if (caught instanceof ApiError && caught.status === 404) setUnavailable(true)
        else setError(errorText(caught, t))
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [slug, previewId, previewDate, version, t])

  useEffect(() => {
    const timer = window.setInterval(() => setClock(Date.now()), 30_000)
    return () => window.clearInterval(timer)
  }, [])

  useEffect(() => {
    if (!calendar || isPreview) return
    const next = nextUnlock(calendar.tiles)
    if (next === null) return
    const wait = Math.min(Math.max(next - (Date.now() + offset) + 1000, 1000), MAX_TIMER_MS)
    const timer = window.setTimeout(() => setVersion((value) => value + 1), wait)
    return () => window.clearTimeout(timer)
  }, [calendar, offset, isPreview])

  const ordered = useMemo(
    () => (calendar ? tileOrder(calendar.tiles, calendar.slug, calendar.layout === 'scrambled') : []),
    [calendar],
  )

  if (unavailable) {
    return (
      <Layout>
        <section className="glass mt-10 rounded-3xl p-8 text-center">
          <p className="text-ink/85">{t('friend.unavailable')}</p>
          <Link to="/" className="btn-ghost mt-6">
            {t('notFound.back')}
          </Link>
        </section>
      </Layout>
    )
  }
  if (!calendar) {
    return (
      <Layout>
        <p className={`mt-10 text-center ${error ? 'text-neon' : 'text-mute'}`}>{error ?? t('common.loading')}</p>
      </Layout>
    )
  }

  const choosePlatform = (value: PlatformKey) => {
    setPlatform(value)
    savePlatform(value)
  }

  const openTile = (tile: Tile) => {
    if (tile.state !== 'unlocked' || tile.track === null) return
    const first = !opened.has(tile.day)
    if (first) {
      const next = new Set(opened).add(tile.day)
      setOpened(next)
      if (slug) saveOpened(slug, next)
    }
    setReveal({ tile, animate: first })
  }

  if (!introSeen) {
    return (
      <Layout>
        <IntroCard
          calendar={calendar}
          platform={platform}
          onPlatform={choosePlatform}
          onStart={() => {
            if (slug) saveIntroSeen(slug)
            setIntroSeen(true)
          }}
        />
      </Layout>
    )
  }

  const icsUrl = `/api/c/${calendar.slug}/reminders.ics?tz=${encodeURIComponent(browserTimezone())}&lang=${i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'}`

  return (
    <Layout wide>
      {isPreview && previewId !== undefined && previewDate && (
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-gold/40 bg-gold/10 px-4 py-2 text-sm text-gold">
          <span>{t('friend.preview', { date: formatDay(previewDate, i18n.language) })}</span>
          <Link to={`/studio/${previewId}`} className="underline">
            {t('friend.backToStudio')}
          </Link>
        </div>
      )}
      <header className="mt-2 text-center">
        <p className="text-xs uppercase tracking-widest text-mute">{t('friend.from', { name: calendar.from_name })}</p>
        <h1 className="mt-1 font-display text-3xl font-bold sm:text-4xl">{calendar.title}</h1>
      </header>
      <div className="mx-auto mt-6 flex w-fit gap-1 rounded-full border border-white/10 p-1" role="tablist">
        {(['grid', 'drops'] as const).map((value) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={tab === value}
            onClick={() => setTab(value)}
            className={`rounded-full px-4 py-1.5 text-sm font-semibold transition ${tab === value ? 'bg-white/15 text-ink' : 'text-mute hover:text-ink'}`}
          >
            {value === 'grid' ? t('friend.tabs.calendar') : t('friend.tabs.drops', { count: opened.size })}
          </button>
        ))}
      </div>
      <div className="mt-6">
        {tab === 'grid' ? (
          <TileGrid tiles={ordered} dayCount={calendar.day_count} slug={calendar.slug} opened={opened} now={clock + offset} onOpen={openTile} />
        ) : (
          <MyDrops tiles={calendar.tiles} opened={opened} platform={platform} onShow={(tile) => setReveal({ tile, animate: false })} />
        )}
      </div>
      <nav className="mt-10 flex flex-wrap justify-center gap-3 text-sm">
        {!isPreview && (
          <a href={icsUrl} className="btn-ghost" download>
            {t('friend.remind')}
          </a>
        )}
        <button type="button" className="btn-ghost" onClick={() => setPicking(true)}>
          {t('friend.changePlatform')}
        </button>
        {!isPreview && (
          <button type="button" className="text-mute underline hover:text-ink" onClick={() => setReporting(true)}>
            {t('friend.reportLink')}
          </button>
        )}
      </nav>
      {reveal && reveal.tile.track && (
        <RevealOverlay
          track={reveal.tile.track}
          day={reveal.tile.day}
          finale={reveal.tile.day === calendar.day_count}
          fromName={calendar.from_name}
          platform={platform}
          animate={reveal.animate}
          onClose={() => setReveal(null)}
        />
      )}
      {picking && (
        <Modal title={t('friend.changePlatform')} closeLabel={t('common.close')} onClose={() => setPicking(false)}>
          <PlatformPicker
            value={platform}
            onChange={(value) => {
              choosePlatform(value)
              setPicking(false)
            }}
          />
        </Modal>
      )}
      {reporting && <ReportDialog slug={calendar.slug} onClose={() => setReporting(false)} />}
    </Layout>
  )
}
