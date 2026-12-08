import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { Layout } from '../Layout'

export function NotFound() {
  const { t } = useTranslation()
  useDocumentTitle(t('notFound.title'))

  return (
    <Layout>
      <section className="pt-12 sm:pt-20">
        <p className="type-poster type-outline text-[clamp(6rem,32vw,13rem)] leading-[0.8]" aria-hidden="true">
          404
        </p>
        <h1 className="type-title mt-8 text-[clamp(2.4rem,8vw,4rem)]">{t('notFound.title')}</h1>
        <Link to="/" className="btn-ghost mt-10">
          {t('notFound.back')}
        </Link>
      </section>
    </Layout>
  )
}
