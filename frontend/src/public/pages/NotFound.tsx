import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { Layout } from '../Layout'

export function NotFound() {
  const { t } = useTranslation()

  return (
    <Layout>
      <section className="pt-16 text-center">
        <h1 className="font-display text-3xl font-bold">{t('notFound.title')}</h1>
        <Link to="/" className="btn-ghost mt-8">
          {t('notFound.back')}
        </Link>
      </section>
    </Layout>
  )
}
