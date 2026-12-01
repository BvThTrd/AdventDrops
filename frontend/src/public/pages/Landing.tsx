import { useTranslation } from 'react-i18next'
import { EqualizerTree } from '../../shared/fx/EqualizerTree'
import { Layout } from '../Layout'

export function Landing() {
  const { t } = useTranslation()

  return (
    <Layout>
      <section className="flex flex-col items-center pt-6 text-center sm:pt-10">
        <EqualizerTree />
        <h1 className="mt-8 font-display text-4xl font-bold tracking-tight sm:text-5xl">{t('app.name')}</h1>
        <p className="mt-3 text-lg text-mute">{t('app.tagline')}</p>
        <p className="glass mt-10 rounded-2xl px-6 py-4 text-sm text-ink/80">{t('app.inviteOnly')}</p>
      </section>
    </Layout>
  )
}
