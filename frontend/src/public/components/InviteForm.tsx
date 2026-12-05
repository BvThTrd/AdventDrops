import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router'
import { api, ApiError } from '../../shared/api'
import { codeState, parseInviteCode } from '../../shared/inviteCode'
import { forgetInvite, rememberedInvite, rememberInvite } from '../inviteMemory'
import { describeError, proveWork, type SessionInfo } from '../session'

type Props = { initialCode?: string; autoSubmit?: boolean; onJoined?: () => void }
/** This browser already uses another invite: the person says whether to leave it for this one. */
type Switch = { code: string; current: string; invite: string }

export function InviteForm({ initialCode = '', autoSubmit = false, onJoined }: Props) {
  const { t } = useTranslation()
  const [code, setCode] = useState(initialCode)
  const [working, setWorking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [joined, setJoined] = useState<SessionInfo | null>(null)
  const [switching, setSwitching] = useState<Switch | null>(null)
  const autoSubmitted = useRef(false)
  const state = codeState(code)

  const submit = async (raw: string, confirmSwitch = false) => {
    const parsed = parseInviteCode(raw)
    if (!parsed) {
      setError(t('join.typo'))
      return
    }
    setWorking(true)
    setError(null)
    try {
      const pow = await proveWork('join')
      const result = await api<SessionInfo>('/join', {
        method: 'POST',
        json: { code: parsed.display, pow, ...(confirmSwitch ? { switch: true } : {}) },
      })
      if (!(await api<SessionInfo>('/session')).active) {
        setError(t('join.cookieBlocked'))
        return
      }
      rememberInvite(parsed.display)
      setJoined(result)
      onJoined?.()
    } catch (caught) {
      if (caught instanceof ApiError && caught.code === 'invite_switch') {
        setSwitching({ code: parsed.display, current: String(caught.body.current ?? ''), invite: String(caught.body.invite ?? '') })
        return
      }
      const invalid = caught instanceof ApiError && caught.code === 'invite_invalid'
      if (invalid && rememberedInvite() === parsed.display) forgetInvite()
      setError(invalid ? t('join.invalid') : describeError(caught, t))
    } finally {
      setWorking(false)
    }
  }

  useEffect(() => {
    if (autoSubmit && initialCode && !autoSubmitted.current) {
      autoSubmitted.current = true
      void submit(initialCode)
    }
    // Runs once for codes arriving through an invite link.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (joined !== null) {
    return (
      <div>
        <p className="type-title text-[clamp(2.5rem,9vw,3.75rem)]">{joined.can_create ? t('join.welcome') : t('join.welcomeBack')}</p>
        <p className="mt-4 text-lg text-body">
          {joined.can_create ? t('join.allowance', { count: joined.uses_left }) : t('join.manageOnly')}
        </p>
        <div className="mt-8 flex flex-wrap gap-3">
          {joined.can_create && (
            <Link to="/new" className="btn-primary min-h-13 flex-1 text-base sm:flex-none">
              {t('join.create')}
            </Link>
          )}
          <Link to="/my" className={`${joined.can_create ? 'btn-ghost' : 'btn-primary'} min-h-13 flex-1 text-base sm:flex-none`}>
            {t('join.myCalendars')}
          </Link>
        </div>
      </div>
    )
  }

  if (switching !== null) {
    const names = { current: switching.current, invite: switching.invite }
    return (
      <div>
        <h2 className="type-title text-[clamp(1.9rem,6vw,2.6rem)]">{t('join.switch.title')}</h2>
        <p className="mt-4 text-lg leading-relaxed text-body">{t('join.switch.body', names)}</p>
        {error && (
          <p className="mt-3 text-sm text-alert" role="alert">
            {error}
          </p>
        )}
        <div className="mt-8 flex flex-wrap gap-3">
          <button
            type="button"
            className="btn-primary min-h-13 flex-1 text-base sm:flex-none"
            disabled={working}
            onClick={() => void submit(switching.code, true)}
          >
            {working ? t('join.checking') : t('join.switch.confirm', names)}
          </button>
          <Link to="/my" className="btn-ghost min-h-13 flex-1 text-base sm:flex-none">
            {t('join.switch.keep', names)}
          </Link>
        </div>
      </div>
    )
  }

  const onSubmit = (event: FormEvent) => {
    event.preventDefault()
    void submit(code)
  }

  return (
    <form onSubmit={onSubmit} noValidate>
      <h2 className="type-title text-[clamp(1.9rem,6vw,2.6rem)]">{t('join.title')}</h2>
      <label htmlFor="invite-code" className="mt-7 block text-sm text-mute">
        {t('join.label')}
      </label>
      <input
        id="invite-code"
        className="field mt-2 min-h-14 text-[1.05rem] font-semibold tracking-[0.08em] uppercase tabular-nums placeholder:font-normal"
        value={code}
        onChange={(event) => {
          setCode(event.target.value)
          setError(null)
        }}
        placeholder={t('join.placeholder')}
        autoComplete="off"
        autoCapitalize="characters"
        spellCheck={false}
        maxLength={64}
        aria-invalid={state === 'typo'}
        aria-describedby="invite-code-help"
      />
      <p id="invite-code-help" className="mt-2 min-h-5 text-sm" role="status">
        {working ? (
          <span className="text-mute">{t('join.checking')}</span>
        ) : error ? (
          <span className="text-alert">{error}</span>
        ) : state === 'typo' ? (
          <span className="text-caution">{t('join.typo')}</span>
        ) : null}
      </p>
      <button type="submit" className="btn-primary mt-4 min-h-13 w-full text-base" disabled={working || state !== 'valid'}>
        {working ? t('join.checking') : t('join.submit')}
      </button>
    </form>
  )
}
