// Adapted from Magic UI "Light Rays" (https://magicui.design/docs/components/light-rays).
// MIT License, Copyright (c) Magic UI.
import { motion, useReducedMotion } from 'motion/react'
import { useMemo, type CSSProperties } from 'react'
import { seededRandom } from '../random'

const BEAMS = ['var(--color-beam-blue)', 'var(--color-beam-violet)', 'var(--color-beam-amber)'] as const

type Props = {
  seed?: string
  count?: number
  speed?: number
  blur?: number
  length?: string
  className?: string
}

export function LightRays({ seed = 'stage', count = 5, speed = 14, blur = 44, length = '72vh', className = '' }: Props) {
  const reduced = useReducedMotion()
  const rays = useMemo(() => {
    const random = seededRandom(seed)
    return Array.from({ length: count }, (_, index) => {
      const duration = speed * (0.75 + random() * 0.5)
      return {
        left: 8 + random() * 84,
        rotate: -26 + random() * 52,
        width: 110 + random() * 150,
        swing: 0.8 + random() * 1.8,
        delay: random() * speed,
        duration,
        intensity: 0.55 + random() * 0.4,
        color: BEAMS[index % BEAMS.length] ?? BEAMS[0],
      }
    })
  }, [seed, count, speed])

  return (
    <div
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 isolate overflow-hidden [mask-image:linear-gradient(to_bottom,black_45%,transparent)] ${className}`}
      style={{ '--rays-blur': `${blur}px`, '--rays-length': length } as CSSProperties}
    >
      {rays.map((ray, index) => (
        <motion.div
          key={index}
          className="absolute -top-[12%] h-(--rays-length) origin-top -translate-x-1/2 rounded-full mix-blend-screen blur-(--rays-blur)"
          style={{
            left: `${ray.left}%`,
            width: ray.width,
            backgroundImage: `linear-gradient(to bottom, color-mix(in srgb, ${ray.color} 82%, transparent), transparent)`,
          }}
          initial={{ rotate: ray.rotate, opacity: ray.intensity * (reduced ? 0.5 : 0.3) }}
          animate={
            reduced
              ? undefined
              : {
                  opacity: [ray.intensity * 0.3, ray.intensity, ray.intensity * 0.3],
                  rotate: [ray.rotate - ray.swing, ray.rotate + ray.swing, ray.rotate - ray.swing],
                }
          }
          transition={{ duration: ray.duration, repeat: Infinity, ease: 'easeInOut', delay: ray.delay, repeatDelay: ray.duration * 0.1 }}
        />
      ))}
    </div>
  )
}
