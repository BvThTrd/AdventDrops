import { useEffect, useRef } from 'react'

type Flake = { x: number; y: number; radius: number; speed: number; phase: number; alpha: number; soft: boolean }

function makeFlakes(width: number, height: number): Flake[] {
  const area = width * height
  const far = Math.round(Math.min(110, Math.max(36, area / 9000)))
  const near = Math.round(Math.min(14, Math.max(5, area / 70000)))
  const flakes: Flake[] = []
  for (let index = 0; index < far + near; index++) {
    const soft = index >= far
    flakes.push({
      x: Math.random(),
      y: Math.random(),
      radius: soft ? 3 + Math.random() * 4 : 0.9 + Math.random() * 1.3,
      speed: soft ? 0.0009 + Math.random() * 0.0006 : 0.0002 + Math.random() * 0.0004,
      phase: Math.random() * Math.PI * 2,
      alpha: soft ? 0.45 + Math.random() * 0.3 : 0.5 + Math.random() * 0.4,
      soft,
    })
  }
  return flakes
}

export function Snow() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const flakes = makeFlakes(window.innerWidth, window.innerHeight)
    let width = 0
    let height = 0
    let frame = 0

    const paint = (time: number) => {
      context.clearRect(0, 0, width, height)
      context.fillStyle = '#ffffff'
      context.shadowColor = '#ffffff'
      for (const flake of flakes) {
        const sway = Math.sin(time / 2200 + flake.phase) * (6 + flake.radius * 3)
        context.globalAlpha = flake.alpha
        context.shadowBlur = flake.soft ? flake.radius * 2.5 : 0
        context.beginPath()
        context.arc(flake.x * width + sway, flake.y * height, flake.radius, 0, Math.PI * 2)
        context.fill()
      }
    }

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      if (still) paint(0)
    }

    const draw = (time: number) => {
      for (const flake of flakes) {
        flake.y += flake.speed
        if (flake.y > 1.03) {
          flake.y = -0.03
          flake.x = Math.random()
        }
      }
      paint(time)
      frame = requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden) frame = requestAnimationFrame(draw)
    }

    resize()
    window.addEventListener('resize', resize)
    if (!still) {
      frame = requestAnimationFrame(draw)
      document.addEventListener('visibilitychange', onVisibility)
    }
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true" />
}
