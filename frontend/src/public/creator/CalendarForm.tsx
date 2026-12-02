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
      <div className="mt-1.5">{children}</div>
      {hint && <span className="mt-1.5 block text-xs text-faint">{hint}</span>}
    </label>
  )
}

function Segmented<T extends string>({ name, options, value, label, onChange }: { name: string; options: readonly T[]; value: T; label: (option: T) => string; onChange: (option: T) => void }) {
  return (
    <div className="grid grid-cols-2 gap-1 rounded-full border border-rule-strong p-1">
      {options.map((option) => (
        <label
          key={option}
          className={`flex min-h-10 cursor-pointer items-center justify-center rounded-full px-3 text-center text-sm font-semibold transition has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${
            value === option ? 'bg-white text-black' : 'text-mute hover:text-ink'
          }`}
        >
          <input type="radio" name={name} className="sr-only" checked={value === option} onChange={() => onChange(option)} />
          {label(option)}
        </label>
      ))}
    </div>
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
    <form onSubmit={submit} className="space-y-6">
      <Field label={t('form.title')}>
        <input className="field text-lg font-semibold" value={values.title} maxLength={80} required onChange={(e) => set('title', e.target.value)} />
      </Field>
      <Field label={t('form.from')}>
        <input className="field" value={values.from_name} maxLength={60} required onChange={(e) => set('from_name', e.target.value)} />
      </Field>
      <Field label={t('form.message')} hint={t('form.messageHint')}>
        <textarea className="field min-h-28 leading-relaxed" value={values.message} maxLength={600} onChange={(e) => set('message', e.target.value)} />
      </Field>
      <div className="grid grid-cols-2 gap-4">
        <Field label={t('form.startDate')}>
          <input type="date" className="field tabular-nums" value={values.start_date} required onChange={(e) => set('start_date', e.target.value)} />
        </Field>
        <Field label={t('form.dayCount')}>
          <input
            type="number"
            className="field tabular-nums"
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
        <div className="mt-1.5">
          <Segmented name="layout" options={['scrambled', 'ordered'] as const} value={values.layout} label={(option) => t(`form.layouts.${option}`)} onChange={(option) => set('layout', option)} />
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-sm text-mute">{t('form.unlock')}</legend>
        <div className="mt-1.5">
          <Segmented name="unlock_mode" options={['local', 'fixed'] as const} value={values.unlock_mode} label={(option) => t(`form.unlockModes.${option}`)} onChange={(option) => set('unlock_mode', option)} />
        </div>
        <p className="mt-2 text-xs text-faint">{t(`form.unlockHints.${values.unlock_mode}`)}</p>
        {values.unlock_mode === 'fixed' && (
          <select
            className="field mt-3"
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
        <p className="text-sm text-alert" role="alert">
          {error}
        </p>
      )}
      <button type="submit" className="btn-primary min-h-13 w-full text-base" disabled={busy}>
        {submitLabel}
      </button>
    </form>
  )
}
