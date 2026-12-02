import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import type { FriendCalendar, PlatformKey } from '../../shared/types'
import { PlatformPicker } from './PlatformPicker'
import { PosterTitle } from './PosterTitle'

type Props = {
  calendar: FriendCalendar
  platform: PlatformKey | null
  onPlatform: (platform: PlatformKey) => void
  onStart: () => void
}

export function IntroCard({ calendar, platform, onPlatform, onStart }: Props) {
  const { t } = useTranslation()
  return (
    <section className="relative pt-6 sm:pt-12">
      <div className="relative grid grid-cols-1 gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-0">
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, ease: [0.16, 1, 0.3, 1] }}
          className="lg:pr-12"
        >
          <PosterTitle calendar={calendar} />
          {calendar.message && (
            <p className="text-halo mt-8 max-w-[36rem] text-lg leading-relaxed whitespace-pre-line text-body">{calendar.message}</p>
          )}
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 18 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.7, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
          className="border-t border-rule pt-8 lg:border-t-0 lg:border-l lg:pt-2 lg:pl-12"
        >
          <PlatformPicker value={platform} onChange={onPlatform} />
          <button type="button" className="btn-primary mt-8 min-h-13 w-full text-base" onClick={onStart}>
            {t('friend.start')}
          </button>
        </motion.div>
      </div>
    </section>
  )
}
