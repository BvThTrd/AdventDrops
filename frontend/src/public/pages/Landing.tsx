import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { EqualizerTree } from '../../shared/fx/EqualizerTree'
import { InviteForm } from '../components/InviteForm'
import { Layout } from '../Layout'
import { useSession } from '../session'

export function Landing() {
  const { t } = useTranslation()
  const { session, refresh } = useSession()

  return (
    <Layout>
      <section className="flex flex-col items-center pt-6 text-center sm:pt-10">
        <EqualizerTree />
        <h1 className="mt-8 font-display text-4xl font-bold tracking-tight sm:text-5xl">{t('app.name')}</h1>
        <p className="mt-3 text-lg text-mute">{t('app.tagline')}</p>
      </section>
      <section className="mx-auto mt-10 max-w-md">
        {session?.active && (
          <Link to="/my" className="btn-ghost mb-4 w-full">
            {t('nav.myCalendars')}
          </Link>
        )}
        <InviteForm onJoined={refresh} />
        <p className="mt-4 text-center text-xs text-mute">{t('app.inviteOnly')}</p>
      </section>
    </Layout>
  )
}
