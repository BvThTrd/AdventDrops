import { useMemo, useState, type FormEvent, type ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import type { CalendarInput } from '../../shared/types'
import { browserTimezone } from './api'

type Props = {
  initial: CalendarInput
  submitLabel: string
  busy: boolean
  error: string | null
  onSubmit: (values: CalendarInput) => void
}

function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="text-sm text-mute">{label}</span>
      <div className="mt-1">{children}</div>
      {hint && <span className="mt-1 block text-xs text-mute/80">{hint}</span>}
    </label>
  )
}

export function CalendarForm({ initial, submitLabel, busy, error, onSubmit }: Props) {
  const { t } = useTranslation()
  const [values, setValues] = useState<CalendarInput>(initial)
  const zones = useMemo(() => {
    const all = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : []
    return all.length > 0 ? all : [browserTimezone()]
  }, [])

  const set = <K extends keyof CalendarInput>(key: K, value: CalendarInput[K]) =>
    setValues((current) => ({ ...current, [key]: value }))

  const submit = (event: FormEvent) => {
    event.preventDefault()
    onSubmit({
      ...values,
      fixed_tz: values.unlock_mode === 'fixed' ? (values.fixed_tz ?? browserTimezone()) : null,
    })
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <Field label={t('form.title')}>
        <input className="field" value={values.title} maxLength={80} required onChange={(e) => set('title', e.target.value)} />
      </Field>
      <Field label={t('form.from')}>
        <input className="field" value={values.from_name} maxLength={60} required onChange={(e) => set('from_name', e.target.value)} />
      </Field>
      <Field label={t('form.message')} hint={t('form.messageHint')}>
        <textarea className="field min-h-24" value={values.message} maxLength={600} onChange={(e) => set('message', e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('form.startDate')}>
          <input type="date" className="field" value={values.start_date} required onChange={(e) => set('start_date', e.target.value)} />
        </Field>
        <Field label={t('form.dayCount')}>
          <input
            type="number"
            className="field"
            min={1}
            max={31}
            value={values.day_count}
            required
            onChange={(e) => set('day_count', Number(e.target.value))}
          />
        </Field>
      </div>
      <fieldset>
        <legend className="text-sm text-mute">{t('form.layout')}</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(['scrambled', 'ordered'] as const).map((layout) => (
            <label key={layout} className={`btn-ghost cursor-pointer ${values.layout === layout ? 'border-gold text-gold' : ''}`}>
              <input type="radio" name="layout" className="sr-only" checked={values.layout === layout} onChange={() => set('layout', layout)} />
              {t(`form.layouts.${layout}`)}
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm text-mute">{t('form.unlock')}</legend>
        <div className="mt-2 grid grid-cols-2 gap-2">
          {(['local', 'fixed'] as const).map((mode) => (
            <label key={mode} className={`btn-ghost cursor-pointer ${values.unlock_mode === mode ? 'border-gold text-gold' : ''}`}>
              <input type="radio" name="unlock_mode" className="sr-only" checked={values.unlock_mode === mode} onChange={() => set('unlock_mode', mode)} />
              {t(`form.unlockModes.${mode}`)}
            </label>
          ))}
        </div>
        <p className="mt-2 text-xs text-mute/80">{t(`form.unlockHints.${values.unlock_mode}`)}</p>
        {values.unlock_mode === 'fixed' && (
          <select
            className="field mt-2"
            value={values.fixed_tz ?? browserTimezone()}
            onChange={(e) => set('fixed_tz', e.target.value)}
            aria-label={t('form.timezone')}
          >
            {zones.map((zone) => (
              <option key={zone} value={zone}>
                {zone.replaceAll('_', ' ')}
              </option>
            ))}
          </select>
        )}
      </fieldset>
      {error && (
        <p className="text-sm text-neon" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary w-full" disabled={busy}>
        {submitLabel}
      </button>
    </form>
  )
}
