// Adapted from Magic UI "Pixel Image" (https://magicui.design/docs/components/pixel-image).
// MIT License, Copyright (c) Magic UI.
import { useReducedMotion } from 'motion/react'
import { useEffect, useMemo, useState } from 'react'
import { seededRandom } from '../random'

type Props = {
  src: string
  className?: string
  grid?: number
  fadeMs?: number
  spreadMs?: number
  colorAtMs?: number
  play?: boolean
}

export function PixelImage({ src, className = '', grid = 6, fadeMs = 650, spreadMs = 950, colorAtMs = 1050, play = true }: Props) {
  const reduced = useReducedMotion()
  const animate = play && !reduced
  const [shown, setShown] = useState(false)
  const [colored, setColored] = useState(false)

  useEffect(() => {
    if (!animate) return
    const frame = requestAnimationFrame(() => setShown(true))
    const timer = window.setTimeout(() => setColored(true), colorAtMs)
    return () => {
      cancelAnimationFrame(frame)
      window.clearTimeout(timer)
    }
  }, [animate, colorAtMs])

  const pieces = useMemo(() => {
    const random = seededRandom(src)
    const size = 100 / grid
    return Array.from({ length: grid * grid }, (_, index) => {
      const left = (index % grid) * size
      const top = Math.floor(index / grid) * size
      return {
        clip: `polygon(${left}% ${top}%, ${left + size}% ${top}%, ${left + size}% ${top + size}%, ${left}% ${top + size}%)`,
        delay: random() * spreadMs,
      }
    })
  }, [grid, spreadMs, src])

  if (!animate) {
    return <img src={src} alt="" className={`object-cover ${className}`} draggable={false} />
  }

  return (
    <div className={`relative overflow-hidden ${className}`} aria-hidden="true">
      {pieces.map((piece, index) => (
        <img
          key={index}
          src={src}
          alt=""
          draggable={false}
          className={`absolute inset-0 size-full object-cover transition-[opacity,filter] ease-out ${shown ? 'opacity-100' : 'opacity-0'} ${colored ? 'grayscale-0' : 'grayscale'}`}
          style={{ clipPath: piece.clip, transitionDelay: `${piece.delay}ms`, transitionDuration: `${fadeMs}ms` }}
        />
      ))}
    </div>
  )
}
