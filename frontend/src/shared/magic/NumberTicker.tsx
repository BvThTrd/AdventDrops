// Adapted from Magic UI "Number Ticker" (https://magicui.design/docs/components/number-ticker).
// MIT License, Copyright (c) Magic UI.
import { useMotionValue, useReducedMotion, useSpring } from 'motion/react'
import { useEffect, useRef, useState } from 'react'

type Props = { value: number; pad?: number; className?: string }

export function NumberTicker({ value, pad = 1, className = '' }: Props) {
  const ref = useRef<HTMLSpanElement>(null)
  const reduced = useReducedMotion()
  const [initial] = useState(value)
  const target = useMotionValue(value)
  const spring = useSpring(target, { damping: 40, stiffness: 140 })

  useEffect(() => {
    if (reduced) spring.jump(value)
    else target.set(value)
  }, [value, reduced, spring, target])

  useEffect(
    () =>
      spring.on('change', (latest) => {
        if (ref.current) ref.current.textContent = String(Math.max(0, Math.round(latest))).padStart(pad, '0')
      }),
    [spring, pad],
  )

  return (
    <span ref={ref} className={`tabular-nums ${className}`}>
      {String(initial).padStart(pad, '0')}
    </span>
  )
}
