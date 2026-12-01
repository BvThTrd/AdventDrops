import { useTranslation } from 'react-i18next'
import { Layout } from '../Layout'

const PARAGRAPHS = ['noAccounts', 'securityLogs', 'cookies', 'players', 'report'] as const

export function Privacy() {
  const { t } = useTranslation()

  return (
    <Layout>
      <article className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold">{t('privacy.title')}</h1>
        {PARAGRAPHS.map((key) => (
          <p key={key} className="mt-4 leading-relaxed text-ink/85">
            {t(`privacy.${key}`)}
          </p>
        ))}
      </article>
    </Layout>
  )
}
