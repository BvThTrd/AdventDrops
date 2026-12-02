// Adapted from Magic UI "Light Rays" (https://magicui.design/docs/components/light-rays).
// MIT License, Copyright (c) Magic UI.
import { motion, useReducedMotion } from 'motion/react'
import { useMemo, type CSSProperties } from 'react'
import { seededRandom } from '../random'

const BEAMS = ['var(--color-light-red)', 'var(--color-light-green)', 'var(--color-light-gold)'] as const

type Props = {
  seed?: string
  count?: number
  speed?: number
  length?: string
  className?: string
}

export function LightRays({ seed = 'stage', count = 7, speed = 14, length = '78vh', className = '' }: Props) {
  const reduced = useReducedMotion()
  const rays = useMemo(() => {
    const random = seededRandom(seed)
    return Array.from({ length: count }, (_, index) => {
      const duration = speed * (0.75 + random() * 0.5)
      return {
        left: 6 + random() * 88,
        rotate: -24 + random() * 48,
        width: 10 + random() * 30,
        blur: 6 + random() * 10,
        swing: 0.8 + random() * 1.8,
        delay: random() * speed,
        duration,
        intensity: 0.4 + random() * 0.35,
        color: BEAMS[index % BEAMS.length] ?? BEAMS[0],
      }
    })
  }, [seed, count, speed])

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 isolate overflow-hidden [mask-image:linear-gradient(to_bottom,black_40%,transparent)] ${className}`}
      style={{ '--rays-length': length } as CSSProperties}
    >
      {rays.map((ray, index) => (
        <motion.div
          key={index}
          className="absolute -top-[8%] h-(--rays-length) origin-top -translate-x-1/2 mix-blend-screen"
          style={{ left: `${ray.left}%`, width: ray.width }}
          initial={{ rotate: ray.rotate, opacity: ray.intensity * (reduced ? 0.6 : 0.35) }}
          animate={
            reduced
              ? undefined
              : {
                  opacity: [ray.intensity * 0.35, ray.intensity, ray.intensity * 0.35],
                  rotate: [ray.rotate - ray.swing, ray.rotate + ray.swing, ray.rotate - ray.swing],
                }
          }
          transition={{ duration: ray.duration, repeat: Infinity, ease: 'easeInOut', delay: ray.delay, repeatDelay: ray.duration * 0.1 }}
        >
          <span
            className="absolute inset-0 rounded-full blur-(--ray-blur)"
            style={
              {
                '--ray-blur': `${ray.blur}px`,
                backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, ${ray.color} 78%, transparent), transparent 92%)`,
              } as CSSProperties
            }
          />
          <span
            className="absolute inset-y-0 left-1/2 w-px -translate-x-1/2"
            style={{ backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, ${ray.color} 45%, white), transparent 80%)` }}
          />
        </motion.div>
      ))}
    </div>
  )
}
