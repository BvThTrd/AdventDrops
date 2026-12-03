import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { StageLights } from '../shared/fx/StageLights'
import { LANGUAGES } from '../shared/i18n'
import { LogoMark } from '../shared/ui/LogoMark'

// poster: the friend's lineup, which takes more of a wide screen than any other page.
type Props = { children: ReactNode; wide?: boolean; poster?: boolean; stage?: string }

export function Layout({ children, wide = false, poster = false, stage }: Props) {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage ?? 'en'
  const frame = poster ? 'max-w-[88rem]' : 'max-w-6xl'

  return (
    <div className="relative isolate flex min-h-dvh flex-col">
      {stage && <StageLights seed={stage} className="-z-10 h-[85vh]" />}
      <header className={`mx-auto flex w-full ${frame} items-center justify-between px-5 pt-[max(1rem,env(safe-area-inset-top))] pb-3 sm:px-8`}>
        <Link
          to="/"
          className="logo-link -ml-0.5 flex min-h-11 items-center gap-2 text-base font-bold tracking-[-0.02em] text-ink [font-stretch:88%]"
        >
          <LogoMark className="h-5 w-auto shrink-0" />
          {t('app.name')}
        </Link>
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
                className={`min-h-11 px-2 text-xs font-semibold tracking-[0.08em] uppercase transition ${
                  current === lng ? 'text-ink' : 'text-faint hover:text-ink'
                }`}
              >
                {lng}
              </button>
            </span>
          ))}
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-5 pb-16 sm:px-8 ${poster ? frame : wide ? 'max-w-6xl' : 'max-w-3xl'}`}>{children}</main>
      <footer className={`mx-auto w-full ${frame} px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:px-8`}>
        <div className="flex items-center justify-between gap-6 border-t border-rule pt-4 text-xs text-faint">
          <span>{t('app.name')}</span>
          <Link to="/privacy" className="flex min-h-11 items-center transition hover:text-ink">
            {t('nav.privacy')}
          </Link>
        </div>
      </footer>
    </div>
  )
}
