import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../shared/api'
import { LogoMark } from '../shared/ui/LogoMark'
import { useDocumentTitle } from '../shared/useDocumentTitle'
import { adminApi, onSignedOut, type AdminInvite } from './api'
import { LANGUAGES } from './i18n'
import { Invites } from './Invites'
import { NewInvite } from './NewInvite'
import { SignIn } from './SignIn'

export function App() {
  const { t, i18n } = useTranslation()
  const [signedIn, setSignedIn] = useState<boolean | null>(null)
  const [invites, setInvites] = useState<AdminInvite[] | null>(null)
  const [version, setVersion] = useState(0)
  const [unreachable, setUnreachable] = useState(false)
  useDocumentTitle(t('console.title'))

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      try {
        const session = await adminApi.session()
        const list = session.active ? await adminApi.invites() : null
        if (cancelled) return
        setSignedIn(session.active)
        setInvites(list)
      } catch (caught) {
        // A 401 here means the session ended between the two calls: the listener below shows the sign-in.
        if (!cancelled && !(caught instanceof ApiError && caught.status === 401)) setUnreachable(true)
      }
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [version])

  useEffect(
    () =>
      onSignedOut(() => {
        setSignedIn(false)
        setInvites(null)
      }),
    [],
  )

  const signOut = async () => {
    try {
      await adminApi.signOut()
    } catch {
      return
    }
    setSignedIn(false)
    setInvites(null)
  }

  const upsert = (invite: AdminInvite) =>
    setInvites((current) => [invite, ...(current ?? []).filter((item) => item.id !== invite.id)].sort((a, b) => b.id - a.id))

  const current = i18n.resolvedLanguage ?? 'en'

  return (
    <div className="flex min-h-dvh flex-col">
      {/* On a phone the controls take a row of their own, so Sign out never leaves the screen. */}
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center justify-between gap-x-4 px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-8">
        <span className="flex min-h-11 flex-wrap items-center gap-x-2 text-base font-bold tracking-[-0.02em] text-ink [font-stretch:88%]">
          <LogoMark className="h-5 w-auto shrink-0" />
          <span className="whitespace-nowrap">Advent Drops</span>
          <span className="font-semibold whitespace-nowrap text-mute [font-stretch:100%]">{t('console.title')}</span>
        </span>
        <div className="ml-auto flex items-center gap-4">
          <div className="flex items-center" role="group" aria-label={t('nav.language')}>
            {LANGUAGES.map((lng, index) => (
              <span key={lng} className="flex items-center">
                {index > 0 && (
                  <span className="text-faint" aria-hidden="true">
                    /
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => void i18n.changeLanguage(lng)}
                  aria-pressed={current === lng}
                  className={`min-h-11 px-2 text-xs font-semibold tracking-[0.08em] uppercase transition ${current === lng ? 'text-ink' : 'text-faint hover:text-ink'}`}
                >
                  {lng}
                </button>
              </span>
            ))}
          </div>
          {signedIn && (
            <button type="button" className="btn-ghost whitespace-nowrap" onClick={() => void signOut()}>
              {t('console.signOut')}
            </button>
          )}
        </div>
      </header>
      <main className="mx-auto w-full max-w-6xl flex-1 px-5 pb-16 sm:px-8">
        {unreachable && (
          <p role="alert" className="pt-24 text-lg text-alert">
            {t('console.unreachable')}
          </p>
        )}
        {signedIn === null && !unreachable && <p className="pt-24 text-lg text-mute">{t('common.loading')}</p>}
        {signedIn === false && !unreachable && <SignIn onSignedIn={() => setVersion((value) => value + 1)} />}
        {signedIn && invites && (
          <div className="grid grid-cols-1 gap-12 pt-10 lg:grid-cols-[minmax(0,1fr)_24rem] lg:gap-14">
            <div className="order-2 lg:order-1">
              <Invites invites={invites} onChanged={upsert} />
            </div>
            <div className="order-1 lg:order-2">
              <NewInvite onCreated={upsert} />
            </div>
          </div>
        )}
      </main>
    </div>
  )
}
