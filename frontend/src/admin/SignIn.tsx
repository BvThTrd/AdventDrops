import { useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { ApiError } from '../shared/api'
import { adminApi } from './api'

const digits = (value: string) => value.replace(/\D/g, '')

export function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const { t } = useTranslation()
  const [password, setPassword] = useState('')
  const [code, setCode] = useState('')
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: FormEvent) => {
    event.preventDefault()
    setWorking(true)
    setError(null)
    try {
      await adminApi.signIn(password, digits(code))
    } catch (caught) {
      setWorking(false)
      setCode('')
      if (caught instanceof ApiError && caught.code === 'locked') {
        const seconds = Number(caught.body.retry_after ?? 60)
        setError(t('console.signIn.locked', { minutes: Math.max(1, Math.ceil(seconds / 60)) }))
      } else if (caught instanceof ApiError && (caught.code === 'admin_invalid' || caught.status === 422)) {
        setError(t('console.signIn.invalid'))
      } else {
        setError(t('console.signIn.generic'))
      }
      return
    }
    // Stays on "Checking..." until the console replaces this form.
    onSignedIn()
  }

  return (
    <section className="max-w-md pt-12 sm:pt-20">
      <h1 className="type-title text-[clamp(3rem,12vw,4.5rem)]">{t('console.title')}</h1>
      <p className="mt-5 leading-relaxed text-body">{t('console.signIn.intro')}</p>
      <form onSubmit={(event) => void submit(event)} className="mt-10 space-y-5" noValidate>
        <label className="block">
          <span className="text-sm text-mute">{t('console.signIn.password')}</span>
          <input
            type="password"
            className="field mt-2"
            autoComplete="current-password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        <label className="block">
          <span className="text-sm text-mute">{t('console.signIn.code')}</span>
          <input
            className="field mt-2 font-semibold tracking-[0.35em] tabular-nums"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={7}
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </label>
        <p role="alert" className="min-h-5 text-sm text-alert">
          {error}
        </p>
        <button
          type="submit"
          className="btn-primary min-h-13 w-full text-base"
          disabled={working || password.length === 0 || digits(code).length !== 6}
        >
          {working ? t('console.signIn.working') : t('console.signIn.submit')}
        </button>
      </form>
    </section>
  )
}
