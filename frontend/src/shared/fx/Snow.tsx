import { useEffect, useRef } from 'react'

type Flake = { x: number; y: number; radius: number; speed: number; phase: number; alpha: number }

export function Snow() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return
    }
    const count = Math.round(Math.min(90, Math.max(26, (window.innerWidth * window.innerHeight) / 17000)))
    const flakes: Flake[] = Array.from({ length: count }, () => {
      const near = Math.random() < 0.18
      return {
        x: Math.random(),
        y: Math.random(),
        radius: near ? 1.8 + Math.random() * 1.6 : 0.7 + Math.random() * 1.0,
        speed: near ? 0.0007 + Math.random() * 0.0005 : 0.00018 + Math.random() * 0.00035,
        phase: Math.random() * Math.PI * 2,
        alpha: near ? 0.9 : 0.45 + Math.random() * 0.35,
      }
    })
    let width = 0
    let height = 0
    let frame = 0

    const resize = () => {
      const ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
    }

    const draw = (time: number) => {
      context.clearRect(0, 0, width, height)
      for (const flake of flakes) {
        flake.y += flake.speed
        if (flake.y > 1.02) {
          flake.y = -0.02
          flake.x = Math.random()
        }
        const sway = Math.sin(time / 2200 + flake.phase) * (6 + flake.radius * 4)
        context.globalAlpha = flake.alpha
        context.fillStyle = '#ffffff'
        context.beginPath()
        context.arc(flake.x * width + sway, flake.y * height, flake.radius, 0, Math.PI * 2)
        context.fill()
      }
      frame = requestAnimationFrame(draw)
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden) {
        frame = requestAnimationFrame(draw)
      }
    }

    resize()
    frame = requestAnimationFrame(draw)
    window.addEventListener('resize', resize)
    document.addEventListener('visibilitychange', onVisibility)
    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener('resize', resize)
      document.removeEventListener('visibilitychange', onVisibility)
    }
  }, [])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true" />
}
