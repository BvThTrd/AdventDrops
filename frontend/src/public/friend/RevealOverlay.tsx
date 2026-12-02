import confetti from 'canvas-confetti'
import { AnimatePresence, motion, useReducedMotion } from 'motion/react'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StageLights } from '../../shared/fx/StageLights'
import { HyperText } from '../../shared/magic/HyperText'
import { PixelImage } from '../../shared/magic/PixelImage'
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
    const timers = [window.setTimeout(() => setPhase('card'), 2300)]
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
      <StageLights seed={`drop-${day}`} focus="center" tone={finale ? 'finale' : 'stage'} className="h-[90vh]" />
      <div className="relative flex min-h-full items-center justify-center px-4 py-8 sm:px-8">
        <AnimatePresence mode="wait">
          {phase === 'announce' ? (
            <motion.div
              key="announce"
              className="flex w-full flex-col items-center text-center"
              exit={{ opacity: 0, scale: 0.98, transition: { duration: 0.2 } }}
            >
              {track.artwork_url && <PixelImage src={track.artwork_url} className="size-52 rounded-[3px] sm:size-64" />}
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
              initial={{ opacity: 0, y: 28 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ duration: 0.5, ease: [0.16, 1, 0.3, 1] }}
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
