import { motion } from 'motion/react'
import { useTranslation } from 'react-i18next'
import { EqualizerTree } from '../../shared/fx/EqualizerTree'
import type { FriendCalendar, PlatformKey } from '../../shared/types'
import { PlatformPicker } from './PlatformPicker'

type Props = {
  calendar: FriendCalendar
  platform: PlatformKey | null
  onPlatform: (platform: PlatformKey) => void
  onStart: () => void
}

export function IntroCard({ calendar, platform, onPlatform, onStart }: Props) {
  const { t } = useTranslation()
  return (
    <motion.section
      initial={{ opacity: 0, y: 24 }}
      animate={{ opacity: 1, y: 0 }}
      className="glass mx-auto mt-4 max-w-md rounded-3xl p-6 text-center sm:p-8"
    >
      <div className="scale-75">
        <EqualizerTree />
      </div>
      <p className="text-sm uppercase tracking-widest text-mute">{t('friend.from', { name: calendar.from_name })}</p>
      <h1 className="mt-2 font-display text-3xl font-bold">{calendar.title}</h1>
      {calendar.message && <p className="mt-4 whitespace-pre-line text-ink/85">{calendar.message}</p>}
      <div className="mt-6 text-left">
        <PlatformPicker value={platform} onChange={onPlatform} />
      </div>
      <button type="button" className="btn-primary mt-6 w-full" onClick={onStart}>
        {t('friend.start')}
      </button>
    </motion.section>
  )
}
