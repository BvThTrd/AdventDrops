import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { LANGUAGES } from '../shared/i18n'

export function Layout({ children, wide = false }: { children: ReactNode; wide?: boolean }) {
  const { t, i18n } = useTranslation()
  const current = i18n.resolvedLanguage ?? 'en'

  return (
    <div className="flex min-h-dvh flex-col">
      <header className="mx-auto flex w-full max-w-5xl items-center justify-between px-5 py-4">
        <Link to="/" className="font-display text-sm font-semibold tracking-wide text-ink/90">
          {t('app.name')}
        </Link>
        <div className="flex items-center gap-1 rounded-full border border-white/10 p-1" role="group" aria-label={t('nav.language')}>
          {LANGUAGES.map((lng) => (
            <button
              key={lng}
              type="button"
              onClick={() => void i18n.changeLanguage(lng)}
              aria-pressed={current === lng}
              className={`rounded-full px-2.5 py-1 text-xs font-semibold uppercase transition ${
                current === lng ? 'bg-white/15 text-ink' : 'text-mute hover:text-ink'
              }`}
            >
              {lng}
            </button>
          ))}
        </div>
      </header>
      <main className={`mx-auto w-full flex-1 px-5 pb-12 ${wide ? 'max-w-5xl' : 'max-w-2xl'}`}>{children}</main>
      <footer className="mx-auto flex w-full max-w-5xl justify-center gap-6 px-5 py-6 text-xs text-mute">
        <Link to="/privacy" className="hover:text-ink">
          {t('nav.privacy')}
        </Link>
      </footer>
    </div>
  )
}
