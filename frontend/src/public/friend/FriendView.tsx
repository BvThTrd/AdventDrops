import { useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api, ApiError } from '../../shared/api'
import { platformLabel } from '../../shared/platforms'
import type { FriendCalendar, PlatformKey, Tile, UnlockedTile } from '../../shared/types'
import { Modal } from '../../shared/ui/Modal'
import { TabPanel, Tabs } from '../../shared/ui/Tabs'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { addDays, browserTimezone, creatorApi, formatDay } from '../creator/api'
import { errorText } from '../errorText'
import { Layout } from '../Layout'
import { TickingCountdown } from './Countdown'
import { IntroCard } from './IntroCard'
import { Lineup } from './Lineup'
import { MyDrops } from './MyDrops'
import { PlatformPicker } from './PlatformPicker'
import { PosterTitle } from './PosterTitle'
import { Recap } from './Recap'
import { calendarOver, recapDrops } from './recap'
import { ReportDialog } from './ReportDialog'
import { RevealOverlay } from './RevealOverlay'
import { loadIntroSeen, loadOpened, loadPlatform, saveIntroSeen, saveOpened, savePlatform } from './storage'
import { nextUnlock, tileOrder } from './tiles'
import { useOpenCounter } from './useOpenCounter'
import { useRatings } from './useRatings'

type Props = { slug?: string; preview?: { calendarId: number; asOf: string } }
const MAX_TIMER_MS = 2 ** 31 - 1
// Long enough to see the white pill glide to the new platform before the dialog closes.
const CHOICE_SETTLE_MS = 380
const DAY_MS = 86_400_000

function StatusLine({ tiles, opened, now, onOpen }: { tiles: Tile[]; opened: Set<number>; now: number; onOpen: (tile: Tile) => void }) {
  const { t } = useTranslation()
  const today = tiles.find((tile) => {
    const since = now - Date.parse(tile.unlock_at)
    return tile.state === 'unlocked' && since >= 0 && since < DAY_MS
  })
  const nextAt = nextUnlock(tiles)
  const next = tiles.find((tile) => tile.state === 'locked' && Date.parse(tile.unlock_at) === nextAt)

  return (
    // Every item is as tall as the Open pill, so the line keeps its height when the pill gives way to text.
    <div className="mt-7 flex flex-wrap items-center gap-x-6 gap-y-3 text-[0.95rem] font-medium">
      {today && today.state === 'unlocked' && today.track && !opened.has(today.day) ? (
        <button type="button" className="btn-holly min-h-12 gap-3 pl-5 text-base" onClick={() => onOpen(today)}>
          <span className="live-dot" aria-hidden="true" />
          {t('friend.status.open', { day: today.day })}
        </button>
      ) : (
        today && (
          <span className="text-halo flex min-h-12 items-center gap-2.5 text-ink">
            <span className="live-dot" aria-hidden="true" />
            {t('friend.status.today', { day: today.day })}
          </span>
        )
      )}
      {next ? (
        <span className="text-halo flex min-h-12 items-center gap-1 text-mute">
          {t('friend.status.nextDrop')} <TickingCountdown unlockAt={next.unlock_at} now={now} />
        </span>
      ) : (
        <span className="text-halo flex min-h-12 items-center text-mute">{t('friend.status.allOut')}</span>
      )}
    </div>
  )
}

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
  const { ratings, ratingFor } = useRatings(isPreview ? undefined : slug)
  useOpenCounter(isPreview ? undefined : slug, opened)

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

  const [view, context] = ((): [string | null, string | null] => {
    if (unavailable) return [t('titles.unavailable'), null]
    if (!calendar) return [null, null]
    if (reveal?.tile.track) return [t('friend.dayLabel', { day: reveal.tile.day }), reveal.tile.track.artist]
    if (isPreview) return [t('titles.preview'), calendar.title]
    if (!introSeen) return [calendar.title, null]
    return [tab === 'grid' ? t('friend.tabs.calendar') : t('friend.tabs.drops', { count: opened.size }), calendar.title]
  })()
  useDocumentTitle(view, context)

  if (unavailable) {
    return (
      <Layout>
        <section className="pt-16 sm:pt-24">
          <h1 className="type-title text-[clamp(2.25rem,8vw,4rem)]">{t('friend.unavailable')}</h1>
          <Link to="/" className="btn-ghost mt-10">
            {t('notFound.back')}
          </Link>
        </section>
      </Layout>
    )
  }
  if (!calendar) {
    return (
      <Layout>
        <p className={`pt-24 text-lg ${error ? 'text-alert' : 'text-mute'}`} role={error ? 'alert' : 'status'}>
          {error ?? t('common.loading')}
        </p>
      </Layout>
    )
  }

  const now = clock + offset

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
      <Layout poster stage={calendar.slug}>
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

  // While a first reveal plays, the poster keeps that day as it was: the name lands once the card closes.
  const posterOpened = reveal?.animate ? new Set([...opened].filter((day) => day !== reveal.tile.day)) : opened
  const icsUrl = `/api/c/${calendar.slug}/reminders.ics?tz=${encodeURIComponent(browserTimezone())}&lang=${i18n.resolvedLanguage === 'fr' ? 'fr' : 'en'}`
  const over = calendarOver(calendar.tiles)
  const nextAt = nextUnlock(calendar.tiles)
  const nextDay = calendar.tiles.find((tile) => tile.state === 'locked' && Date.parse(tile.unlock_at) === nextAt)?.day ?? null

  return (
    <Layout poster stage={calendar.slug}>
      {isPreview && previewId !== undefined && previewDate && (
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 rounded-lg border border-caution/40 px-4 py-2 text-sm text-caution">
          <span>{t('friend.preview', { date: formatDay(previewDate, i18n.language) })}</span>
          <Link to={`/studio/${previewId}`} className="flex min-h-11 items-center underline underline-offset-4">
            {t('friend.backToStudio')}
          </Link>
        </div>
      )}
      <header className="relative pt-6 sm:pt-12">
        <div className="relative">
          <PosterTitle calendar={calendar} />
          <StatusLine tiles={calendar.tiles} opened={opened} now={now} onOpen={openTile} />
        </div>
      </header>
      {over && (
        <Recap
          slug={calendar.slug}
          title={calendar.title}
          fromName={calendar.from_name}
          drops={recapDrops(calendar.tiles)}
          opened={opened}
          ratings={ratings}
          platform={platform}
        />
      )}
      <Tabs
        id="friend"
        className="relative z-10 mt-10"
        tabs={[
          { value: 'grid', label: t('friend.tabs.calendar') },
          { value: 'drops', label: t('friend.tabs.drops', { count: opened.size }) },
        ]}
        value={tab}
        onChange={setTab}
      />
      <TabPanel id="friend" value={tab} className="relative mt-12">
        {tab === 'grid' ? (
          <Lineup
            tiles={ordered}
            dayCount={calendar.day_count}
            startDate={calendar.start_date}
            opened={posterOpened}
            now={now}
            nextDay={nextDay}
            climbing={calendar.layout === 'ordered'}
            onOpen={openTile}
          />
        ) : (
          <MyDrops
            tiles={calendar.tiles}
            opened={opened}
            platform={platform}
            ratings={ratings}
            onShow={(tile) => setReveal({ tile, animate: false })}
          />
        )}
      </TabPanel>
      <footer className="relative mt-16 flex flex-wrap items-center gap-x-8 gap-y-3 border-t border-rule pt-5 text-[0.95rem]">
        <p className="flex flex-1 flex-wrap items-center gap-x-3 text-body">
          {platform && <span>{t('friend.listenOn', { platform: platformLabel(platform) })}</span>}
          <button type="button" className="btn-quiet" onClick={() => setPicking(true)}>
            {t('friend.changePlatform')}
          </button>
        </p>
        {!isPreview && (
          <a href={icsUrl} className="btn-ghost" download>
            {t('friend.remind')}
          </a>
        )}
        {!isPreview && (
          <button type="button" className="btn-quiet" onClick={() => setReporting(true)}>
            {t('friend.reportLink')}
          </button>
        )}
      </footer>
      {reveal && reveal.tile.track && (
        <RevealOverlay
          track={reveal.tile.track}
          day={reveal.tile.day}
          date={formatDay(addDays(calendar.start_date, reveal.tile.day - 1), i18n.language)}
          finale={reveal.tile.day === calendar.day_count}
          fromName={calendar.from_name}
          platform={platform}
          animate={reveal.animate}
          rating={isPreview ? undefined : ratingFor(reveal.tile.day)}
          onClose={() => setReveal(null)}
        />
      )}
      {picking && (
        <Modal title={t('friend.changePlatform')} closeLabel={t('common.close')} onClose={() => setPicking(false)}>
          <PlatformPicker
            value={platform}
            onChange={(value) => {
              choosePlatform(value)
              window.setTimeout(() => setPicking(false), CHOICE_SETTLE_MS)
            }}
          />
        </Modal>
      )}
      {reporting && <ReportDialog slug={calendar.slug} onClose={() => setReporting(false)} />}
    </Layout>
  )
}
