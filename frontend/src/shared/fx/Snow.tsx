import { useEffect, useRef } from 'react'

type Flake = { x: number; y: number; radius: number; speed: number; phase: number }

export function Snow({ density = 70 }: { density?: number }) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      return
    }
    const flakes: Flake[] = Array.from({ length: density }, () => ({
      x: Math.random(),
      y: Math.random(),
      radius: 0.6 + Math.random() * 1.8,
      speed: 0.00025 + Math.random() * 0.0006,
      phase: Math.random() * Math.PI * 2,
    }))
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
      context.fillStyle = 'rgba(234, 242, 255, 0.75)'
      for (const flake of flakes) {
        flake.y += flake.speed * (1 + flake.radius / 2)
        if (flake.y > 1.02) {
          flake.y = -0.02
          flake.x = Math.random()
        }
        const sway = Math.sin(time / 1800 + flake.phase) * 12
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
  }, [density])

  return <canvas ref={canvasRef} className="pointer-events-none fixed inset-0 h-full w-full" aria-hidden="true" />
}
