import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'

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
      <div className="mt-1 flex gap-2">
        <input
          id={id}
          readOnly
          value={value}
          className="field py-2 font-mono text-xs"
          onFocus={(event) => event.currentTarget.select()}
        />
        <button type="button" className="btn-ghost shrink-0" onClick={() => void copy()}>
          {copied ? t('common.copied') : t('common.copy')}
        </button>
      </div>
    </div>
  )
}
