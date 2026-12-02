import { useEffect, useRef } from 'react'
import { seededRandom } from '../random'

type Layer = 'far' | 'mid' | 'near'
type Branch = { at: number; length: number; angle: number }
type Design = { branches: Branch[]; plate: number; tip: number }
type Flake = {
  layer: Layer
  x: number
  y: number
  radius: number
  fall: number
  sway: number
  swayRate: number
  spin: number
  angle: number
  tumble: number
  phase: number
  alpha: number
  design: number
}

const DESIGNS = 6
const LAYERS: Record<Layer, { density: number; min: number; max: number; size: [number, number]; fall: [number, number]; sway: [number, number]; alpha: [number, number] }> = {
  far: { density: 14_000, min: 28, max: 80, size: [0.6, 1.4], fall: [0.012, 0.03], sway: [3, 8], alpha: [0.35, 0.7] },
  mid: { density: 40_000, min: 14, max: 28, size: [3.6, 6.4], fall: [0.03, 0.055], sway: [8, 16], alpha: [0.55, 0.85] },
  near: { density: 150_000, min: 4, max: 9, size: [8, 13], fall: [0.06, 0.1], sway: [14, 26], alpha: [0.6, 0.85] },
}
// Sprites are drawn once at the largest size of their layer and only ever scaled down.
const SPRITE_RADIUS: Record<Exclude<Layer, 'far'>, number> = { mid: 6.5, near: 13 }

function between(random: () => number, [low, high]: [number, number]): number {
  return low + random() * (high - low)
}

/** Stellar crystals: six arms, a few pairs of side branches, sometimes a hexagonal plate or forked tips. */
function designs(random: () => number): Design[] {
  return Array.from({ length: DESIGNS }, () => {
    const count = 1 + Math.floor(random() * 3)
    const branches = Array.from({ length: count }, (_, index) => ({
      at: 0.32 + ((index + random() * 0.6) / count) * 0.5,
      length: 0.2 + random() * 0.24,
      angle: ((52 + random() * 10) * Math.PI) / 180,
    }))
    return { branches, plate: random() < 0.5 ? 0.18 + random() * 0.1 : 0, tip: random() < 0.5 ? 0.14 : 0 }
  })
}

function crystal(design: Design, radius: number, ratio: number, soft: boolean): HTMLCanvasElement {
  const span = Math.ceil((radius * 1.35 + 4) * 2)
  const sprite = document.createElement('canvas')
  sprite.width = Math.ceil(span * ratio)
  sprite.height = sprite.width
  const context = sprite.getContext('2d')!
  context.scale(ratio, ratio)
  context.translate(span / 2, span / 2)
  context.strokeStyle = '#ffffff'
  context.lineCap = 'round'
  context.lineJoin = 'round'
  context.shadowColor = 'rgba(255, 255, 255, 0.85)'
  context.shadowBlur = Math.max(1.5, radius * 0.3)
  if (soft) context.filter = 'blur(0.6px)'
  const arm = Math.max(0.9, radius * 0.1)
  for (let index = 0; index < 6; index++) {
    context.save()
    context.rotate((index * Math.PI) / 3)
    context.lineWidth = arm
    context.beginPath()
    context.moveTo(0, 0)
    context.lineTo(0, -radius)
    context.stroke()
    context.lineWidth = arm * 0.72
    for (const branch of design.branches) {
      const y = -radius * branch.at
      const length = radius * branch.length
      const dx = Math.sin(branch.angle) * length
      const dy = Math.cos(branch.angle) * length
      context.beginPath()
      context.moveTo(-dx, y - dy)
      context.lineTo(0, y)
      context.lineTo(dx, y - dy)
      context.stroke()
    }
    if (design.tip) {
      const length = radius * design.tip
      context.beginPath()
      context.moveTo(-length * 0.55, -radius - length * 0.15)
      context.lineTo(0, -radius + length * 0.45)
      context.lineTo(length * 0.55, -radius - length * 0.15)
      context.stroke()
    }
    context.restore()
  }
  if (design.plate) {
    const plate = radius * design.plate
    context.lineWidth = arm * 0.7
    context.beginPath()
    for (let index = 0; index <= 6; index++) {
      const turn = (index * Math.PI) / 3
      context.lineTo(Math.sin(turn) * plate, -Math.cos(turn) * plate)
    }
    context.stroke()
  }
  return sprite
}

function makeFlakes(width: number, height: number, random: () => number): Flake[] {
  const area = width * height
  return (Object.keys(LAYERS) as Layer[]).flatMap((layer) => {
    const spec = LAYERS[layer]
    const count = Math.round(Math.min(spec.max, Math.max(spec.min, area / spec.density)))
    return Array.from({ length: count }, () => ({
      layer,
      x: random(),
      y: random(),
      radius: between(random, spec.size),
      fall: between(random, spec.fall),
      sway: between(random, spec.sway),
      swayRate: 0.25 + random() * 0.35,
      spin: (random() < 0.5 ? -1 : 1) * (0.15 + random() * 0.4),
      angle: random() * Math.PI * 2,
      tumble: 0.4 + random() * 0.6,
      phase: random() * Math.PI * 2,
      alpha: between(random, spec.alpha),
      design: Math.floor(random() * DESIGNS),
    }))
  })
}

/** Snow in three depths: far specks, small crystals, and a few large soft ones turning close by. */
export function Snow() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!canvas || !context) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const random = seededRandom(`snow:${Date.now()}`)
    const crystals = designs(random)
    const flakes = makeFlakes(window.innerWidth, window.innerHeight, random)
    let sprites: Record<'mid' | 'near', HTMLCanvasElement[]> = { mid: [], near: [] }
    let width = 0
    let height = 0
    let ratio = 1
    let frame = 0
    let last = 0

    const paint = (time: number) => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.clearRect(0, 0, width, height)
      context.fillStyle = '#ffffff'
      for (const flake of flakes) {
        const seconds = time / 1000
        const x = flake.x * width + Math.sin(seconds * flake.swayRate + flake.phase) * flake.sway
        const y = flake.y * height
        context.globalAlpha = flake.alpha
        if (flake.layer === 'far') {
          context.beginPath()
          context.arc(x, y, flake.radius, 0, Math.PI * 2)
          context.fill()
          continue
        }
        const sprite = sprites[flake.layer][flake.design]
        if (!sprite) continue
        const size = (sprite.width / ratio) * (flake.radius / SPRITE_RADIUS[flake.layer])
        const turn = flake.layer === 'near' ? 0.74 + 0.26 * Math.cos(seconds * flake.tumble + flake.phase) : 1
        context.save()
        context.translate(x, y)
        context.rotate(flake.angle + seconds * flake.spin)
        context.scale(turn, 1)
        context.drawImage(sprite, -size / 2, -size / 2, size, size)
        context.restore()
      }
      context.globalAlpha = 1
    }

    const step = (time: number) => {
      const seconds = last === 0 ? 0 : Math.min((time - last) / 1000, 0.1)
      last = time
      for (const flake of flakes) {
        flake.y += flake.fall * seconds
        if (flake.y > 1.04) {
          flake.y = -0.04
          flake.x = random()
        }
      }
      paint(time)
      frame = requestAnimationFrame(step)
    }

    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, 2)
      width = canvas.clientWidth
      height = canvas.clientHeight
      canvas.width = width * ratio
      canvas.height = height * ratio
      sprites = {
        mid: crystals.map((design) => crystal(design, SPRITE_RADIUS.mid, ratio, false)),
        near: crystals.map((design) => crystal(design, SPRITE_RADIUS.near, ratio, true)),
      }
      if (still) paint(0)
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!document.hidden) frame = requestAnimationFrame(step)
    }

    resize()
    window.addEventListener('resize', resize)
    if (!still) {
      frame = requestAnimationFrame(step)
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
