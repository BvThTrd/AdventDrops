import { useTranslation } from 'react-i18next'
import { PLATFORMS } from '../../shared/platforms'
import type { PlatformKey } from '../../shared/types'

type Props = { value: PlatformKey | null; onChange: (platform: PlatformKey) => void }

export function PlatformPicker({ value, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <fieldset>
      <legend className="font-display text-sm font-semibold">{t('friend.whereListen')}</legend>
      <div className="mt-3 grid grid-cols-2 gap-2">
        {PLATFORMS.map((platform) => (
          <label
            key={platform.key}
            className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-2.5 text-sm transition ${
              value === platform.key ? 'border-gold bg-gold/10 text-ink' : 'border-white/10 bg-white/5 text-ink/80 hover:bg-white/10'
            }`}
          >
            <input
              type="radio"
              name="platform"
              className="sr-only"
              checked={value === platform.key}
              onChange={() => onChange(platform.key)}
            />
            <span className="size-2.5 shrink-0 rounded-full" style={{ backgroundColor: platform.color }} />
            {platform.label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}
