import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import { api, ApiError } from '../../shared/api'
import { Layout } from '../Layout'
import { describeError, proveWork } from '../session'

export function EditExchange() {
  const { t } = useTranslation()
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
      <section className="glass mt-8 rounded-3xl p-6 text-center sm:p-8">
        <h1 className="font-display text-xl font-bold">{t('edit.title')}</h1>
        <p className={`mt-4 ${error ? 'text-neon' : 'text-mute'}`} role="status">
          {error ?? t('edit.checking')}
        </p>
      </section>
    </Layout>
  )
}
