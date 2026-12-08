import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { InviteForm } from '../components/InviteForm'
import { Layout } from '../Layout'
import { useSession } from '../session'

const DEMO: readonly ('tba' | 'out')[] = ['tba', 'tba', 'out', 'tba', 'tba', 'tba', 'tba']
const STEPS = ['paste', 'share', 'drop'] as const

export function Landing() {
  const { t } = useTranslation()
  const { session, refresh } = useSession()
  useDocumentTitle(null)

  return (
    <Layout wide stage="advent-drops">
      <section className="relative grid grid-cols-1 gap-12 pt-8 sm:pt-16 lg:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)] lg:gap-0">
        <div className="relative lg:pr-14">
          <motion.h1
            initial={{ opacity: 0, y: 18 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.8, ease: [0.16, 1, 0.3, 1] }}
            className="type-title text-[clamp(3.4rem,15vw,7rem)]"
          >
            {t('app.name')}
          </motion.h1>
          <p className="text-halo mt-6 max-w-[26rem] text-[clamp(1.3rem,4.6vw,1.75rem)] leading-tight font-medium tracking-[-0.02em] text-ink">
            {t('app.tagline')}
          </p>
          <ol className="mt-12 flex flex-wrap items-start gap-x-5 gap-y-1 border-t border-rule pt-5" aria-hidden="true">
            {DEMO.map((kind, index) => (
              <li key={index} className="flex items-start gap-1">
                <span className="mt-[0.2em] text-[0.65rem] font-semibold text-mute tabular-nums">{String(index + 1).padStart(2, '0')}</span>
                <span className={`type-poster relative text-[clamp(1.5rem,5.8vw,2.4rem)] ${kind === 'tba' ? 'type-outline' : 'text-ink'}`}>
                  {kind === 'tba' ? t('friend.tba') : t('friend.openNow')}
                  {kind === 'out' && <span className="spotlight [--beam-length:7rem]" aria-hidden="true" />}
                </span>
              </li>
            ))}
          </ol>
        </div>
        <div className="relative border-t border-rule pt-10 lg:border-t-0 lg:border-l lg:pt-2 lg:pl-14">
          {session?.active && (
            <Link to="/my" className="btn-ghost mb-8 w-full">
              {t('nav.myCalendars')}
            </Link>
          )}
          <InviteForm onJoined={refresh} />
          <p className="mt-5 text-sm leading-relaxed text-mute">{t('app.inviteOnly')}</p>
        </div>
      </section>
      <section className="relative mt-20 grid grid-cols-1 border-t border-rule sm:grid-cols-3">
        {STEPS.map((step, index) => (
          <div key={step} className={`py-7 sm:pt-8 sm:pr-8 ${index > 0 ? 'border-t border-rule sm:border-t-0 sm:border-l sm:pl-8' : ''}`}>
            <h2 className="text-xl font-semibold tracking-[-0.02em]">{t(`landing.steps.${step}.title`)}</h2>
            <p className="mt-2 leading-relaxed text-mute">{t(`landing.steps.${step}.body`)}</p>
          </div>
        ))}
      </section>
    </Layout>
  )
}
