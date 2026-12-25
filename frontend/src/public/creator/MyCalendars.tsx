import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate, useSearchParams } from 'react-router'
import { api } from '../../shared/api'
import type { CalendarSummary, ReceivedCalendar } from '../../shared/types'
import { ChartIcon, CheckIcon, CopyIcon, ShareIcon } from '../../shared/ui/icons'
import { Modal } from '../../shared/ui/Modal'
import { tabId } from '../../shared/ui/tabIds'
import { TabPanel, Tabs } from '../../shared/ui/Tabs'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { InviteForm } from '../components/InviteForm'
import { errorText } from '../errorText'
import { forgetInvite, rememberedInvite } from '../inviteMemory'
import { Layout } from '../Layout'
import { useSession } from '../session'
import { creatorApi, formatRange } from './api'
import { DuplicateDialog } from './DuplicateDialog'
import { OtherDevice } from './OtherDevice'
import { PublishDialog } from './PublishDialog'
import { isWrapped } from '../../shared/wrapped'
import { StatusMark } from './StatusMark'

type Shelf = 'created' | 'received'

function Separator() {
  return (
    <span className="text-faint" aria-hidden="true">
      /
    </span>
  )
}

function ReceivedList({ calendars, onRemove }: { calendars: ReceivedCalendar[]; onRemove: (slug: string) => void }) {
  const { t, i18n } = useTranslation()
  return (
    <>
      <ul>
        {calendars.length === 0 && <li className="border-b border-rule py-10 text-lg text-mute">{t('my.received.empty')}</li>}
        {calendars.map((calendar) => (
          <li key={calendar.slug} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-rule py-6">
            <div className="min-w-0">
              <h2 className="truncate text-[clamp(1.5rem,5vw,2.1rem)] font-semibold tracking-[-0.03em]">{calendar.title}</h2>
              <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-body">
                {calendar.from_name.trim() && (
                  <>
                    <span>{t('my.received.from', { name: calendar.from_name })}</span>
                    <Separator />
                  </>
                )}
                <span className="tabular-nums">{formatRange(calendar.start_date, calendar.day_count, i18n.language)}</span>
              </p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                className="btn-ghost"
                aria-label={t('my.received.removeLabel', { title: calendar.title })}
                onClick={() => onRemove(calendar.slug)}
              >
                {t('my.received.remove')}
              </button>
              <Link to={`/c/${calendar.slug}`} className="btn-primary min-w-24">
                {t('my.received.open')}
              </Link>
            </div>
          </li>
        ))}
      </ul>
      <p className="mt-6 max-w-2xl text-sm leading-relaxed text-faint">{t('my.received.hint')}</p>
    </>
  )
}

export function MyCalendars() {
  const { t, i18n } = useTranslation()
  const [search, setSearch] = useSearchParams()
  const shelf: Shelf = search.get('tab') === 'received' ? 'received' : 'created'
  useDocumentTitle(shelf === 'received' ? t('my.tabs.received') : t('my.title'), shelf === 'received' ? t('my.title') : null)
  const navigate = useNavigate()
  const { session, refresh } = useSession()
  const [calendars, setCalendars] = useState<CalendarSummary[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [received, setReceived] = useState<ReceivedCalendar[] | null>(null)

  useEffect(() => {
    if (!session?.active) return
    const load = async () => {
      try {
        const [made, sent] = await Promise.all([creatorApi.list(), creatorApi.received()])
        setCalendars(made)
        setReceived(sent)
      } catch (caught) {
        setError(errorText(caught, t))
      }
    }
    void load()
  }, [session?.active, t])

  // Back on this tab after opening a calendar in another one, or on another device: the list catches up.
  useEffect(() => {
    if (!session?.active) return
    const sync = () => {
      if (document.visibilityState === 'visible') creatorApi.received().then(setReceived, () => undefined)
    }
    document.addEventListener('visibilitychange', sync)
    return () => document.removeEventListener('visibilitychange', sync)
  }, [session?.active])

  const [confirmForget, setConfirmForget] = useState(false)
  const [duplicating, setDuplicating] = useState<CalendarSummary | null>(null)
  const [sharing, setSharing] = useState<CalendarSummary | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const duplicated = (copy: CalendarSummary) => {
    setDuplicating(null)
    // Newest first, like the server's list: the copy lands at the top.
    setCalendars((current) => [copy, ...(current ?? [])])
    setNotice(t('my.duplicated', { title: copy.title }))
    refresh()
  }

  // The tab lives in the address, so coming back from a received calendar lands on the same list.
  const choose = (next: Shelf) => setSearch(next === 'received' ? { tab: 'received' } : {}, { replace: true })
  // The server leaves out the invite's own calendars: opening your own share link is not receiving it.
  const sent = received ?? []
  const remove = async (slug: string) => {
    const before = received
    setReceived((current) => current?.filter((calendar) => calendar.slug !== slug) ?? null)
    // The row and its button are gone: keep the keyboard on the list's tab instead of the page top.
    document.getElementById(tabId('my', 'received'))?.focus()
    try {
      await creatorApi.forgetReceived(slug)
    } catch (caught) {
      setReceived(before)
      setError(errorText(caught, t))
    }
  }

  const forget = async () => {
    forgetInvite()
    await api('/session/logout', { method: 'POST' })
    navigate('/')
  }

  if (session && !session.active) {
    const remembered = rememberedInvite()
    return (
      <Layout>
        <section className="pt-16 sm:pt-24">
          <h1 className="type-title text-[clamp(2.5rem,9vw,4.5rem)]">{t('my.title')}</h1>
          {remembered ? (
            <div className="mt-6 max-w-xl">
              <p className="text-lg text-body">{t('my.signingBack')}</p>
              <div className="mt-10">
                <InviteForm initialCode={remembered} autoSubmit onJoined={refresh} />
              </div>
            </div>
          ) : (
            <>
              <p className="mt-6 max-w-xl text-lg text-body">{t('my.noSession')}</p>
              <Link to="/" className="btn-primary mt-10">
                {t('notFound.back')}
              </Link>
            </>
          )}
        </section>
      </Layout>
    )
  }

  return (
    <Layout wide>
      <div className="flex flex-wrap items-end justify-between gap-6 pt-10 sm:pt-16">
        <div>
          <h1 className="type-title text-[clamp(2.75rem,10vw,5rem)]">{t('my.title')}</h1>
          {session?.can_create && <p className="mt-4 text-body">{t('join.allowance', { count: session.uses_left })}</p>}
        </div>
        {session?.can_create && (
          <Link to="/new" className="btn-primary min-h-13 text-base">
            {t('join.create')}
          </Link>
        )}
      </div>
      {error && (
        <p className="mt-6 text-alert" role="alert">
          {error}
        </p>
      )}
      <div role="status">
        {notice && (
          <p className="mt-6 flex items-center gap-2 text-ink">
            <CheckIcon size={18} className="shrink-0 text-pine" />
            {notice}
          </p>
        )}
      </div>
      {(calendars !== null || error !== null) && (
        <Tabs
          id="my"
          className="mt-10"
          tabs={[
            { value: 'created', label: t('my.tabs.count', { label: t('my.tabs.created'), count: calendars?.length ?? 0 }) },
            { value: 'received', label: t('my.tabs.count', { label: t('my.tabs.received'), count: sent.length }) },
          ]}
          value={shelf}
          onChange={choose}
        />
      )}
      {shelf === 'received' ? (
        <TabPanel id="my" value="received">
          {(calendars !== null || error !== null) && <ReceivedList calendars={sent} onRemove={(slug) => void remove(slug)} />}
        </TabPanel>
      ) : (
        <TabPanel id="my" value="created">
          <ul>
            {calendars?.length === 0 && <li className="border-b border-rule py-10 text-lg text-mute">{t('my.empty')}</li>}
            {/* Calendars still running come first; the ones that have wrapped keep their order after them. */}
            {calendars
              ?.toSorted((a, b) => Number(isWrapped(a)) - Number(isWrapped(b)))
              .map((calendar) => (
              <li key={calendar.id} className="flex flex-wrap items-center justify-between gap-x-6 gap-y-4 border-b border-rule py-6">
                <div className="min-w-0">
                  <h2 className="truncate text-[clamp(1.5rem,5vw,2.1rem)] font-semibold tracking-[-0.03em]">{calendar.title}</h2>
                  <p className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-body">
                    <StatusMark status={calendar.status} wrapped={isWrapped(calendar)} />
                    <Separator />
                    <span className="tabular-nums">{formatRange(calendar.start_date, calendar.day_count, i18n.language)}</span>
                    <Separator />
                    <span className="tabular-nums">{t('my.songs', { placed: calendar.placed_count, total: calendar.day_count })}</span>
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  {calendar.published_at !== null && (
                    <Link to={`/studio/${calendar.id}/stats`} className="btn-ghost">
                      <ChartIcon size={16} />
                      {t('stats.button')}
                    </Link>
                  )}
                  {calendar.status === 'published' && (
                    <a className="btn-ghost" href={calendar.share_url}>
                      {t('my.view')}
                    </a>
                  )}
                  {calendar.status === 'published' && (
                    <button
                      type="button"
                      // Like Duplicate, an icon alone on a phone keeps Edit on the same row.
                      className="btn-ghost max-sm:w-11 max-sm:px-0"
                      aria-label={t('my.shareLabel', { title: calendar.title })}
                      onClick={() => setSharing(calendar)}
                    >
                      <ShareIcon size={16} />
                      <span className="max-sm:hidden">{t('publish.share')}</span>
                    </button>
                  )}
                  {session?.can_create && calendar.status !== 'disabled' && (
                    <button
                      type="button"
                      // On a phone the icon alone keeps Edit on the same row; its name stays whole.
                      className="btn-ghost max-sm:w-11 max-sm:px-0"
                      aria-label={t('my.duplicateLabel', { title: calendar.title })}
                      onClick={() => setDuplicating(calendar)}
                    >
                      <CopyIcon size={16} />
                      <span className="max-sm:hidden">{t('my.duplicate')}</span>
                    </button>
                  )}
                  <Link to={`/studio/${calendar.id}`} className="btn-primary min-w-24">
                    {t('my.edit')}
                  </Link>
                </div>
              </li>
            ))}
          </ul>
          {session?.has_invite && <OtherDevice />}
          <button type="button" onClick={() => setConfirmForget(true)} className="btn-danger mt-8">
            {t('my.forget')}
          </button>
        </TabPanel>
      )}
      {sharing && <PublishDialog calendar={sharing} editUrl={null} showEditLink={false} onClose={() => setSharing(null)} />}
      {duplicating && session && (
        <DuplicateDialog
          calendar={duplicating}
          usesLeft={session.uses_left}
          onClose={() => setDuplicating(null)}
          onDone={duplicated}
        />
      )}
      {confirmForget && (
        <Modal title={t('my.forgetTitle')} closeLabel={t('common.close')} onClose={() => setConfirmForget(false)}>
          <p className="leading-relaxed text-body">{t('my.forgetBody')}</p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button type="button" className="btn-ghost flex-1 sm:flex-none" onClick={() => setConfirmForget(false)}>
              {t('common.cancel')}
            </button>
            <button type="button" className="btn-danger flex-1 sm:flex-none" onClick={() => void forget()}>
              {t('my.forget')}
            </button>
          </div>
        </Modal>
      )}
    </Layout>
  )
}
