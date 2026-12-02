// Adapted from Magic UI "Hyper Text" (https://magicui.design/docs/components/hyper-text).
// MIT License, Copyright (c) Magic UI.
import { useReducedMotion } from 'motion/react'
import { useEffect, useRef, type ElementType } from 'react'

const SCRAMBLE = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789'

type Props = {
  text: string
  as?: ElementType
  className?: string
  duration?: number
  delay?: number
  play?: boolean
}

// Assistive tech reads the real text, never the scramble.
export function HyperText({ text, as: Tag = 'span', className = '', duration = 900, delay = 0, play = true }: Props) {
  const reduced = useReducedMotion()
  const visible = useRef<HTMLSpanElement>(null)

  useEffect(() => {
    const node = visible.current
    if (!node || !play || reduced) return
    let frame = 0
    let start: number | null = null
    const step = (time: number) => {
      start ??= time
      const progress = Math.min((time - start) / duration, 1)
      const settled = Math.floor(progress * text.length)
      node.textContent = Array.from(text, (char, index) =>
        index < settled || char === ' ' ? char : SCRAMBLE.charAt(Math.floor(Math.random() * SCRAMBLE.length)),
      ).join('')
      if (progress < 1) frame = requestAnimationFrame(step)
    }
    const timer = window.setTimeout(() => {
      frame = requestAnimationFrame(step)
    }, delay)
    return () => {
      window.clearTimeout(timer)
      cancelAnimationFrame(frame)
      node.textContent = text
    }
  }, [text, play, reduced, duration, delay])

  return (
    <Tag className={className}>
      <span className="sr-only">{text}</span>
      <span ref={visible} aria-hidden="true">
        {text}
      </span>
    </Tag>
  )
}
