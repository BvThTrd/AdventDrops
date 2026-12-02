import { motion, useReducedMotion } from 'motion/react'
import { useId } from 'react'
import { useTranslation } from 'react-i18next'
import { PLATFORMS } from '../../shared/platforms'
import type { PlatformKey } from '../../shared/types'
import { CheckIcon } from '../../shared/ui/icons'

type Props = { value: PlatformKey | null; onChange: (platform: PlatformKey) => void }

const GLIDE = { type: 'spring', stiffness: 480, damping: 38, mass: 0.9 } as const

/** Pills, like every other choice in the app; the white fill glides to the platform you pick. */
export function PlatformPicker({ value, onChange }: Props) {
  const { t } = useTranslation()
  const id = useId()
  const reduced = useReducedMotion()

  return (
    <fieldset>
      <legend className="type-title text-2xl">{t('friend.whereListen')}</legend>
      <div className="mt-5 grid grid-cols-2 gap-2">
        {PLATFORMS.map((platform) => {
          const selected = value === platform.key
          return (
            <label
              key={platform.key}
              className={`relative isolate flex min-h-12 cursor-pointer items-center justify-between gap-2 rounded-full border px-4 text-[0.95rem] font-medium transition-colors duration-200 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-white ${
                selected ? 'border-transparent text-black' : 'border-rule-strong text-body hover:border-white/60 hover:bg-white/[0.06] hover:text-ink'
              }`}
            >
              <input
                type="radio"
                name={`platform-${id}`}
                className="sr-only"
                checked={selected}
                onChange={() => onChange(platform.key)}
              />
              {selected && (
                <motion.span
                  layoutId={`${id}-chosen`}
                  className="absolute inset-0 -z-10 rounded-full bg-white"
                  transition={reduced ? { duration: 0 } : GLIDE}
                  aria-hidden="true"
                />
              )}
              <span className="truncate">{platform.label}</span>
              {selected && (
                <motion.span
                  initial={reduced ? false : { scale: 0.4, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ duration: 0.25, delay: reduced ? 0 : 0.12, ease: [0.16, 1, 0.3, 1] }}
                  className="flex shrink-0"
                  aria-hidden="true"
                >
                  <CheckIcon size={16} />
                </motion.span>
              )}
            </label>
          )
        })}
      </div>
    </fieldset>
  )
}
