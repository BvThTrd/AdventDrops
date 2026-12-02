import { useTranslation } from 'react-i18next'
import { PLATFORMS } from '../../shared/platforms'
import type { PlatformKey } from '../../shared/types'

type Props = { value: PlatformKey | null; onChange: (platform: PlatformKey) => void }

export function PlatformPicker({ value, onChange }: Props) {
  const { t } = useTranslation()
  return (
    <fieldset>
      <legend className="type-title text-2xl">{t('friend.whereListen')}</legend>
      <div className="mt-5 grid grid-cols-2 border-t border-l border-rule">
        {PLATFORMS.map((platform) => {
          const selected = value === platform.key
          return (
            <label
              key={platform.key}
              className={`flex min-h-13 cursor-pointer items-center gap-3 border-r border-b border-rule px-3.5 text-[0.95rem] font-medium transition has-[:focus-visible]:outline-2 has-[:focus-visible]:-outline-offset-2 has-[:focus-visible]:outline-white ${
                selected ? 'bg-white text-black' : 'text-body hover:bg-white/[0.06] hover:text-ink'
              }`}
            >
              <input
                type="radio"
                name="platform"
                className="sr-only"
                checked={selected}
                onChange={() => onChange(platform.key)}
              />
              <span
                className={`flex size-4 shrink-0 items-center justify-center rounded-full border ${selected ? 'border-black' : 'border-rule-strong'}`}
                aria-hidden="true"
              >
                {selected && <span className="size-2 rounded-full bg-black" />}
              </span>
              {platform.label}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
