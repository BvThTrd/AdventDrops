import confetti from 'canvas-confetti'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Vinyl } from '../../shared/fx/Vinyl'
import type { PlatformKey, PublicTrack } from '../../shared/types'
import { SongCard } from './SongCard'

type Phase = 'box' | 'open' | 'vinyl' | 'card'
type Props = {
  track: PublicTrack
  day: number
  finale: boolean
  fromName: string
  platform: PlatformKey | null
  animate: boolean
  onClose: () => void
}

const SNOW = ['#ffffff', '#eaf2ff', '#ffc94a']
const FINALE = ['#ffc94a', '#ff3d5a', '#22e3a0', '#ffffff']

function burst(finale: boolean) {
  void confetti({ particleCount: finale ? 160 : 70, spread: finale ? 140 : 95, startVelocity: finale ? 45 : 28, gravity: 0.6, scalar: 0.9, colors: finale ? FINALE : SNOW, shapes: ['circle'], origin: { y: 0.45 }, disableForReducedMotion: true })
  if (finale) {
    void confetti({ particleCount: 90, angle: 60, spread: 70, origin: { x: 0, y: 0.7 }, colors: FINALE, disableForReducedMotion: true })
    void confetti({ particleCount: 90, angle: 120, spread: 70, origin: { x: 1, y: 0.7 }, colors: FINALE, disableForReducedMotion: true })
  }
}

export function RevealOverlay({ track, day, finale, fromName, platform, animate, onClose }: Props) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<Phase>(animate && !reduced ? 'box' : 'card')

  useEffect(() => {
    if (phase === 'card') return
    const timers = [
      window.setTimeout(() => setPhase('open'), 450),
      window.setTimeout(() => setPhase('vinyl'), 850),
      window.setTimeout(() => burst(finale), 1450),
      window.setTimeout(() => setPhase('card'), 1800),
    ]
    return () => timers.forEach((timer) => window.clearTimeout(timer))
    // The sequence starts once; skipping jumps straight to the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  const gift = finale ? 'from-gold to-amber-600' : 'from-neon to-rose-700'

  return (
    <motion.div
      className="fixed inset-0 z-50 flex items-center justify-center overflow-y-auto bg-night-950/85 p-4 backdrop-blur-md"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      onClick={() => (phase === 'card' ? onClose() : setPhase('card'))}
      role="dialog"
      aria-modal="true"
      aria-label={t('friend.dayLabel', { day })}
    >
      <AnimatePresence mode="wait">
        {phase !== 'card' ? (
          <motion.div key="gift" className="relative flex size-64 items-center justify-center" exit={{ opacity: 0, scale: 0.9 }}>
            {phase === 'vinyl' &&
              [0, 1, 2].map((ring) => (
                <motion.span
                  key={ring}
                  className={`absolute size-40 rounded-full border-2 ${finale ? 'border-gold' : 'border-mint'}`}
                  initial={{ scale: 0.6, opacity: 0.8 }}
                  animate={{ scale: 2.4, opacity: 0 }}
                  transition={{ duration: 1.1, delay: ring * 0.18, ease: 'easeOut' }}
                />
              ))}
            <motion.div
              className="absolute"
              initial={{ y: 30, scale: 0.4, opacity: 0 }}
              animate={phase === 'vinyl' ? { y: -70, scale: 1, opacity: 1 } : { y: 30, scale: 0.4, opacity: 0 }}
              transition={{ type: 'spring', stiffness: 160, damping: 14 }}
            >
              <Vinyl className="size-44" cover={track.artwork_url} />
            </motion.div>
            <motion.div
              className="relative size-36"
              initial={{ scale: 0.3, rotate: -10, y: 140 }}
              animate={phase === 'vinyl' ? { scale: 0.9, rotate: 0, y: 70 } : { scale: 1, rotate: 0, y: 0 }}
              transition={{ type: 'spring', stiffness: 220, damping: 15 }}
            >
              <div className={`absolute inset-x-0 bottom-0 h-28 rounded-2xl bg-gradient-to-b ${gift} shadow-2xl`} />
              <motion.div className="absolute bottom-0 left-1/2 h-28 w-5 -translate-x-1/2 bg-gold/90" animate={phase === 'box' ? { scaleY: 1 } : { scaleY: 0 }} style={{ originY: 0 }} />
              <motion.div
                className={`absolute -left-2 -right-2 top-0 h-10 rounded-xl bg-gradient-to-b ${gift} shadow-lg`}
                animate={phase === 'box' ? { y: 0, rotate: 0, opacity: 1 } : { y: -90, rotate: -24, opacity: 0 }}
                transition={{ type: 'spring', stiffness: 260, damping: 18 }}
              >
                <span className="absolute left-1/2 top-0 h-10 w-5 -translate-x-1/2 bg-gold/90" />
              </motion.div>
              <span className="absolute inset-x-0 -bottom-10 text-center font-display text-sm text-ink/80">
                {finale ? t('friend.bigDrop') : t('friend.dayLabel', { day })}
              </span>
            </motion.div>
          </motion.div>
        ) : (
          <motion.div key="card" className="w-full" initial={{ opacity: 0, y: 30, scale: 0.96 }} animate={{ opacity: 1, y: 0, scale: 1 }} transition={{ type: 'spring', stiffness: 200, damping: 20 }}>
            <SongCard track={track} day={day} fromName={fromName} platform={platform} />
            <p className="mt-4 text-center text-xs text-mute">{t('friend.tapToClose')}</p>
          </motion.div>
        )}
      </AnimatePresence>
    </motion.div>
  )
}
