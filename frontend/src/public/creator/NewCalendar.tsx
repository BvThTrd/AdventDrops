import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { CalendarInput } from '../../shared/types'
import { useDocumentTitle } from '../../shared/useDocumentTitle'
import { errorText } from '../errorText'
import { Layout } from '../Layout'
import { CalendarForm } from './CalendarForm'
import { creatorApi, defaultStartDate } from './api'

export function NewCalendar() {
  const { t } = useTranslation()
  useDocumentTitle(t('new.title'))
  const navigate = useNavigate()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const initial: CalendarInput = {
    title: '',
    from_name: '',
    message: '',
    start_date: defaultStartDate(),
    day_count: 24,
    layout: 'scrambled',
    unlock_mode: 'local',
    fixed_tz: null,
  }

  const create = async (values: CalendarInput) => {
    setBusy(true)
    setError(null)
    try {
      const calendar = await creatorApi.create(values)
      navigate(`/studio/${calendar.id}`, { replace: true })
    } catch (caught) {
      setError(errorText(caught, t))
      setBusy(false)
    }
  }

  return (
    <Layout>
      <section className="pt-10 sm:pt-16">
        <h1 className="type-title text-[clamp(2.75rem,10vw,4.75rem)]">{t('new.title')}</h1>
        <p className="mt-5 max-w-xl text-lg text-mute">{t('new.intro')}</p>
        <div className="mt-10 max-w-xl border-t border-rule pt-8">
          <CalendarForm initial={initial} submitLabel={t('new.submit')} busy={busy} error={error} onSubmit={(values) => void create(values)} />
        </div>
      </section>
    </Layout>
  )
}
