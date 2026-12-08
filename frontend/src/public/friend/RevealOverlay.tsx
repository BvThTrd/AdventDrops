import confetti from 'canvas-confetti'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StageLights } from '../../shared/fx/StageLights'
import { HyperText } from '../../shared/magic/HyperText'
import type { PlatformKey, PublicTrack } from '../../shared/types'
import type { RatingProps } from './RatingFaces'
import { SongCard } from './SongCard'

type Props = {
  track: PublicTrack
  day: number
  date: string
  finale: boolean
  fromName: string
  platform: PlatformKey | null
  animate: boolean
  rating?: RatingProps
  onClose: () => void
}

const SNOWFALL = ['#ffffff', '#ffffff', '#f2c14e']
const EASE_OUT_EXPO = [0.16, 1, 0.3, 1] as const
// Long enough for the cover to come into focus and the name to settle before the card fades in.
const ANNOUNCE_MS = 2500

function snowBurst() {
  for (const x of [0.2, 0.5, 0.8]) {
    void confetti({
      particleCount: 60,
      spread: 110,
      startVelocity: 32,
      gravity: 0.45,
      scalar: 0.8,
      ticks: 260,
      colors: SNOWFALL,
      shapes: ['circle'],
      origin: { x, y: 0.35 },
      disableForReducedMotion: true,
    })
  }
}

export function RevealOverlay({ track, day, date, finale, fromName, platform, animate, rating, onClose }: Props) {
  const { t } = useTranslation()
  const reduced = useReducedMotion()
  const [phase, setPhase] = useState<'announce' | 'card'>(animate && !reduced ? 'announce' : 'card')

  useEffect(() => {
    if (phase !== 'announce') return
    const timers = [window.setTimeout(() => setPhase('card'), ANNOUNCE_MS)]
    if (finale) timers.push(window.setTimeout(snowBurst, 1100))
    return () => timers.forEach((timer) => window.clearTimeout(timer))
    // The announcement runs once; a tap skips straight to the card.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose()
    }
    document.addEventListener('keydown', onKey)
    return () => document.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <motion.div
      className="fixed inset-0 z-50 overflow-y-auto bg-black"
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      transition={{ duration: 0.25 }}
      onClick={() => (phase === 'card' ? onClose() : setPhase('card'))}
      role="dialog"
      aria-modal="true"
      aria-label={t('friend.dayLabel', { day })}
    >
      {/* Once the card is up the rig dims instead of cutting out: the show ends on a fade. */}
      <motion.div
        className="pointer-events-none absolute inset-0"
        initial={false}
        animate={{ opacity: phase === 'card' ? 0.4 : 1 }}
        transition={{ duration: 1.6, ease: EASE_OUT_EXPO }}
      >
        <StageLights seed={`drop-${day}`} focus="center" tone={finale ? 'finale' : 'stage'} className="h-[90vh]" />
      </motion.div>
      <div className="relative flex min-h-full items-center justify-center px-4 py-8 sm:px-8">
        {/* The announcement sits over the card's place, so the two cross-fade on the spot. popLayout would
            do it by injecting a style tag, which the Content-Security-Policy refuses. */}
        <AnimatePresence>
          {phase === 'announce' ? (
            <motion.div
              key="announce"
              className="absolute inset-0 flex flex-col items-center justify-center px-4 text-center sm:px-8"
              exit={{ opacity: 0, scale: 1.03, filter: 'blur(8px)', transition: { duration: 0.75, ease: EASE_OUT_EXPO } }}
            >
              {track.artwork_url && (
                <motion.img
                  src={track.artwork_url}
                  alt=""
                  draggable={false}
                  className="size-52 rounded-[3px] object-cover sm:size-64"
                  initial={{ opacity: 0, scale: 1.08, filter: 'blur(18px) grayscale(1)' }}
                  animate={{ opacity: 1, scale: 1, filter: 'blur(0px) grayscale(0)' }}
                  transition={{ duration: 1.6, delay: 0.15, ease: EASE_OUT_EXPO }}
                />
              )}
              <HyperText
                text={track.artist}
                className="type-poster mt-8 max-w-full text-[clamp(2.6rem,12vw,6rem)] break-words text-ink"
                duration={1100}
                delay={250}
              />
              <p className={`type-meta mt-5 ${finale ? 'text-gold' : ''}`}>{finale ? t('friend.bigDrop') : t('friend.dayLabel', { day })}</p>
            </motion.div>
          ) : (
            <motion.div
              key="card"
              className="w-full"
              initial={{ opacity: 0, y: 24 }}
              animate={{ opacity: 1, y: 0 }}
              // After the announcement the card fades in over it; a day opened again shows its card at once.
              transition={animate ? { duration: 0.9, delay: 0.2, ease: EASE_OUT_EXPO } : { duration: 0.45, ease: EASE_OUT_EXPO }}
            >
              <SongCard track={track} day={day} date={date} fromName={fromName} platform={platform} rating={rating} onClose={onClose} />
              <p className="mt-4 text-center text-xs text-faint">{t('friend.tapToClose')}</p>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </motion.div>
  )
}
