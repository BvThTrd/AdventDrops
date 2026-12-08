import { useTranslation } from 'react-i18next'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { Layout } from '../Layout'

const PARAGRAPHS = ['noAccounts', 'securityLogs', 'cookies', 'ratings', 'opens', 'received', 'players', 'report'] as const

export function Privacy() {
  const { t } = useTranslation()
  useDocumentTitle(t('privacy.title'))

  return (
    <Layout>
      <article className="pt-12 sm:pt-20">
        <h1 className="type-title text-[clamp(2.75rem,10vw,5rem)]">{t('privacy.title')}</h1>
        <div className="mt-10 max-w-[38rem] border-t border-rule">
          {PARAGRAPHS.map((key) => (
            <p key={key} className="border-b border-rule py-5 text-[1.05rem] leading-relaxed text-body">
              {t(`privacy.${key}`)}
            </p>
          ))}
        </div>
      </article>
    </Layout>
  )
}
