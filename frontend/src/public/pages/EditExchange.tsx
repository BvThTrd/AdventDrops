import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { api, ApiError } from '../../shared/api'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { Layout } from '../Layout'
import { describeError, proveWork } from '../session'

export function EditExchange() {
  const { t } = useTranslation()
  useDocumentTitle(t('edit.title'))
  const navigate = useNavigate()
  const [token] = useState(() => window.location.hash.slice(1))
  const [error, setError] = useState<string | null>(token ? null : t('edit.missing'))
  const started = useRef(false)

  useEffect(() => {
    if (window.location.hash) {
      window.history.replaceState(window.history.state, '', window.location.pathname)
    }
    if (!token || started.current) return
    started.current = true
    const exchange = async () => {
      try {
        const pow = await proveWork('edit')
        const result = await api<{ calendar_id: number }>('/edit/exchange', {
          method: 'POST',
          json: { token, pow },
        })
        if (!(await api<{ active: boolean }>('/session')).active) {
          setError(t('join.cookieBlocked'))
          return
        }
        navigate(`/studio/${result.calendar_id}`, { replace: true })
      } catch (caught) {
        setError(
          caught instanceof ApiError && caught.code === 'link_invalid'
            ? t('edit.invalid')
            : describeError(caught, t),
        )
      }
    }
    void exchange()
  }, [navigate, t, token])

  return (
    <Layout>
      <section className="pt-16 sm:pt-24">
        <h1 className="type-title text-[clamp(2.4rem,8vw,4rem)]">{t('edit.title')}</h1>
        <p className={`mt-6 max-w-xl text-lg ${error ? 'text-alert' : 'text-mute'}`} role="status">
          {error ?? t('edit.checking')}
        </p>
      </section>
    </Layout>
  )
}
