import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router'
import type { CalendarInput } from '../../shared/types'
import { errorText } from '../errorText'
import { Layout } from '../Layout'
import { CalendarForm } from './CalendarForm'
import { creatorApi, defaultStartDate } from './api'

export function NewCalendar() {
  const { t } = useTranslation()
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
      <section className="glass mt-6 rounded-3xl p-6 sm:p-8">
        <h1 className="font-display text-2xl font-bold">{t('new.title')}</h1>
        <p className="mt-2 text-sm text-mute">{t('new.intro')}</p>
        <div className="mt-6">
          <CalendarForm initial={initial} submitLabel={t('new.submit')} busy={busy} error={error} onSubmit={(values) => void create(values)} />
        </div>
      </section>
    </Layout>
  )
}
