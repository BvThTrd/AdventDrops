import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from './icons'

export function CopyField({ label, value }: { label: string; value: string }) {
  const { t } = useTranslation()
  const id = useId()
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    await navigator.clipboard.writeText(value)
    setCopied(true)
    window.setTimeout(() => setCopied(false), 1500)
  }

  return (
    <div>
      <label htmlFor={id} className="text-sm text-mute">
        {label}
      </label>
      <div className="mt-1.5 flex gap-2">
        <input
          id={id}
          readOnly
          value={value}
          className="field min-w-0 py-2.5 tracking-[0.01em] text-body sm:text-[0.82rem]"
          onFocus={(event) => event.currentTarget.select()}
        />
        <button type="button" className="btn-ghost w-28 shrink-0 px-3" onClick={() => void copy()}>
          {copied && <CheckIcon size={16} />}
          {copied ? t('common.copied') : t('common.copy')}
        </button>
      </div>
    </div>
  )
}
