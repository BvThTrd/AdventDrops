import { useEffect, useRef } from 'react'
import { seededRandom } from '../random'

type Rgb = readonly [number, number, number]
type Focus = 'title' | 'center'
type Tone = 'stage' | 'finale'
type Props = { seed?: string; focus?: Focus; tone?: Tone; className?: string }

type Fixture = {
  sourceX: number
  fromX: number
  fromY: number
  targetX: number
  targetY: number
  sweep: number
  period: number
  phase: number
  spread: number
  power: number
  strike: number
  sprite: HTMLCanvasElement
}

type Placed = { x: number; y: number; angle: number; spread: number; reach: number; alpha: number; sprite: HTMLCanvasElement }
type Mote = { x: number; y: number; fall: number; drift: number; size: number; phase: number }

const WARM: Rgb = [255, 228, 180]
const RED: Rgb = [255, 90, 100]
const GREEN: Rgb = [79, 214, 140]
const GOLD: Rgb = [255, 212, 121]
const SPRITE_WIDTH = 48
const SPRITE_HEIGHT = 192
const STRIPS = 32
const HAZE_SIZE = 256
const LENS_HALF_WIDTH = 3
const SOURCE_DEPTH = 0.06
const FRAME_MS = 33
const CONVERGE_MS = 1700
const STILL_AT = 4000
const MOTE_COUNT = 160
const GAIN = 0.6

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** How much light crosses a beam at `across` (0 on the axis, 1 at the edge): a defined body plus a hot core. */
function crossLight(across: number): number {
  return 0.62 * smoothstep(1, 0.45, across) + 0.38 * Math.exp(-((across / 0.2) ** 2))
}

function lengthFade(along: number): number {
  return (1 - along) ** 1.5
}

function easeOutExpo(t: number): number {
  return t >= 1 ? 1 : 1 - 2 ** (-10 * t)
}

/** One beam drawn once, straight down: the gel at the edges, nearly white in the core. */
function beamSprite(gel: Rgb, whiteCore: number): HTMLCanvasElement {
  const sprite = document.createElement('canvas')
  sprite.width = SPRITE_WIDTH
  sprite.height = SPRITE_HEIGHT
  const context = sprite.getContext('2d')!
  const image = context.createImageData(SPRITE_WIDTH, SPRITE_HEIGHT)
  for (let row = 0; row < SPRITE_HEIGHT; row++) {
    const fade = lengthFade(row / (SPRITE_HEIGHT - 1))
    for (let column = 0; column < SPRITE_WIDTH; column++) {
      const across = Math.abs(((column + 0.5) / SPRITE_WIDTH) * 2 - 1)
      const white = whiteCore * Math.exp(-((across / 0.16) ** 2))
      const index = (row * SPRITE_WIDTH + column) * 4
      image.data[index] = gel[0] + (255 - gel[0]) * white
      image.data[index + 1] = gel[1] + (255 - gel[1]) * white
      image.data[index + 2] = gel[2] + (255 - gel[2]) * white
      image.data[index + 3] = Math.round(255 * crossLight(across) * fade)
    }
  }
  context.putImageData(image, 0, 0)
  return sprite
}

/** A tileable field of soft clouds; only its alpha matters, it thins the beams where the haze is thin. */
function hazeTile(random: () => number): HTMLCanvasElement {
  const tile = document.createElement('canvas')
  tile.width = HAZE_SIZE
  tile.height = HAZE_SIZE
  const context = tile.getContext('2d')!
  context.fillStyle = 'rgba(0,0,0,0.42)'
  context.fillRect(0, 0, HAZE_SIZE, HAZE_SIZE)
  for (let index = 0; index < 36; index++) {
    const x = random() * HAZE_SIZE
    const y = random() * HAZE_SIZE
    const radius = 24 + random() * 60
    const alpha = 0.18 + random() * 0.3
    for (const dx of [-HAZE_SIZE, 0, HAZE_SIZE]) {
      for (const dy of [-HAZE_SIZE, 0, HAZE_SIZE]) {
        const gradient = context.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, radius)
        gradient.addColorStop(0, `rgba(0,0,0,${alpha})`)
        gradient.addColorStop(1, 'rgba(0,0,0,0)')
        context.fillStyle = gradient
        context.fillRect(x + dx - radius, y + dy - radius, radius * 2, radius * 2)
      }
    }
  }
  return tile
}

function rig(focus: Focus, tone: Tone, random: () => number): Fixture[] {
  const [left, right] = random() < 0.5 ? [RED, GREEN] : [GREEN, RED]
  const gels = tone === 'finale' ? [GOLD, GOLD, GOLD] : [left, WARM, right]
  const stations =
    focus === 'center'
      ? [
          { sourceX: 0.2, fromX: -0.15, fromY: 0.9, targetX: 0.5, targetY: 0.47, sweep: 0.012, spread: 3.4, power: 0.8, strike: 350 },
          { sourceX: 0.5, fromX: 0.5, fromY: 0.47, targetX: 0.5, targetY: 0.47, sweep: 0.008, spread: 3, power: 1, strike: 1300 },
          { sourceX: 0.8, fromX: 1.15, fromY: 0.9, targetX: 0.5, targetY: 0.47, sweep: 0.012, spread: 3.4, power: 0.8, strike: 350 },
        ]
      : [
          { sourceX: 0.3, fromX: 0.5, fromY: 0.42, targetX: 0.5, targetY: 0.42, sweep: 0.06, spread: 3.6, power: 0.9, strike: 700 },
          { sourceX: 0.5, fromX: 0.42, fromY: 1, targetX: 0.42, targetY: 1, sweep: 0.035, spread: 2.8, power: 1, strike: 1150 },
          { sourceX: 0.7, fromX: 0.5, fromY: 0.42, targetX: 0.5, targetY: 0.42, sweep: 0.06, spread: 3.6, power: 0.9, strike: 900 },
        ]
  return stations.map((station, index) => ({
    ...station,
    spread: (station.spread * Math.PI) / 180,
    period: (focus === 'center' ? 9_000 : 21_000) + random() * 9_000,
    phase: random() * Math.PI * 2,
    sprite: beamSprite(gels[index] ?? WARM, gels[index] === RED || gels[index] === GREEN ? 0.45 : 0.8),
  }))
}

function lightAt(x: number, y: number, beam: Placed): number {
  const dx = x - beam.x
  const dy = y - beam.y
  const sin = Math.sin(beam.angle)
  const cos = Math.cos(beam.angle)
  const along = dx * sin + dy * cos
  if (along <= 0 || along >= beam.reach) return 0
  const half = LENS_HALF_WIDTH + Math.tan(beam.spread) * along
  const across = Math.abs(dx * cos - dy * sin) / half
  if (across >= 1) return 0
  return crossLight(across) * lengthFade(along / beam.reach) * beam.alpha
}

/** Follow spots in haze: a few beams operated slowly from above, dust lit only where the light passes. */
export function StageLights({ seed = 'stage', focus = 'title', tone = 'stage', className = '' }: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const wrapper = wrapperRef.current
    const canvas = canvasRef.current
    const context = canvas?.getContext('2d')
    if (!wrapper || !canvas || !context) return
    const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const random = seededRandom(`${seed}:${focus}:${tone}`)
    const fixtures = rig(focus, tone, random)
    const haze = context.createPattern(hazeTile(random), 'repeat')
    const motes: Mote[] = Array.from({ length: MOTE_COUNT }, () => ({
      x: random(),
      y: random(),
      fall: 0.006 + random() * 0.012,
      drift: 0.004 + random() * 0.008,
      size: 0.6 + random() * 1,
      phase: random() * Math.PI * 2,
    }))
    const started = performance.now()
    let width = 0
    let height = 0
    let ratio = 1
    let frame = 0
    let last = 0
    let visible = true

    const place = (fixture: Fixture, elapsed: number): Placed => {
      const settle = focus === 'center' ? easeOutExpo(Math.min(1, elapsed / CONVERGE_MS)) : 1
      const swing = Math.sin((elapsed / fixture.period) * Math.PI * 2 + fixture.phase) * fixture.sweep
      const x = fixture.sourceX * width
      const y = -SOURCE_DEPTH * height
      const targetX = (fixture.fromX + (fixture.targetX - fixture.fromX) * settle + swing) * width
      const targetY = (fixture.fromY + (fixture.targetY - fixture.fromY) * settle) * height
      const angle = Math.atan2(targetX - x, targetY - y)
      const reach = ((height - y) / Math.max(Math.cos(angle), 0.3)) * 1.05
      const lit = smoothstep(fixture.strike - 500, fixture.strike, elapsed)
      return { x, y, angle, spread: fixture.spread, reach, alpha: GAIN * fixture.power * lit, sprite: fixture.sprite }
    }

    const paintBeam = (beam: Placed) => {
      const tangent = Math.tan(beam.spread)
      const rows = SPRITE_HEIGHT / STRIPS
      context.save()
      context.translate(beam.x, beam.y)
      context.rotate(-beam.angle)
      context.globalAlpha = beam.alpha
      for (let strip = 0; strip < STRIPS; strip++) {
        const top = (beam.reach * strip) / STRIPS
        const bottom = (beam.reach * (strip + 1)) / STRIPS
        const half = LENS_HALF_WIDTH + (tangent * (top + bottom)) / 2
        context.drawImage(beam.sprite, 0, strip * rows, SPRITE_WIDTH, rows, -half, top, half * 2, bottom - top)
      }
      context.restore()
    }

    const paint = (elapsed: number, seconds: number) => {
      context.setTransform(ratio, 0, 0, ratio, 0, 0)
      context.globalCompositeOperation = 'source-over'
      context.globalAlpha = 1
      context.clearRect(0, 0, width, height)
      const beams = fixtures.map((fixture) => place(fixture, elapsed))
      context.globalCompositeOperation = 'lighter'
      beams.forEach(paintBeam)
      if (haze) {
        context.globalCompositeOperation = 'destination-in'
        context.globalAlpha = 1
        haze.setTransform(new DOMMatrix().translateSelf(-elapsed * 0.006, -elapsed * 0.002).scaleSelf(2.2))
        context.fillStyle = haze
        context.fillRect(0, 0, width, height)
      }
      context.globalCompositeOperation = 'lighter'
      context.fillStyle = '#fff6e8'
      for (const mote of motes) {
        mote.y += mote.fall * seconds
        mote.x += Math.sin(elapsed / 3200 + mote.phase) * mote.drift * seconds
        if (mote.y > 1.02) {
          mote.y = -0.02
          mote.x = random()
        }
        const x = mote.x * width
        const y = mote.y * height
        let light = 0
        for (const beam of beams) light = Math.max(light, lightAt(x, y, beam))
        if (light < 0.004) continue
        const twinkle = 0.55 + 0.45 * Math.sin(elapsed / 380 + mote.phase * 7)
        const glow = Math.min(1, light * 5 * twinkle)
        context.globalAlpha = glow
        context.beginPath()
        context.arc(x, y, mote.size, 0, Math.PI * 2)
        context.fill()
        if (glow > 0.5) {
          context.globalAlpha = (glow - 0.5) * 0.3
          context.beginPath()
          context.arc(x, y, mote.size * 3.2, 0, Math.PI * 2)
          context.fill()
        }
      }
    }

    const tick = (now: number) => {
      frame = requestAnimationFrame(tick)
      if (now - last < FRAME_MS) return
      const seconds = last === 0 ? 0 : Math.min((now - last) / 1000, 0.1)
      last = now
      paint(now - started, seconds)
    }

    const run = () => {
      cancelAnimationFrame(frame)
      last = 0
      if (!still && visible && !document.hidden) frame = requestAnimationFrame(tick)
    }

    const resize = () => {
      ratio = Math.min(window.devicePixelRatio || 1, 1.5)
      width = wrapper.clientWidth
      height = wrapper.clientHeight
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
      paint(still ? STILL_AT : performance.now() - started, 0)
    }

    const sizes = new ResizeObserver(resize)
    sizes.observe(wrapper)
    const sight = new IntersectionObserver(([entry]) => {
      visible = entry?.isIntersecting ?? true
      run()
    })
    sight.observe(wrapper)
    document.addEventListener('visibilitychange', run)
    resize()
    run()
    return () => {
      cancelAnimationFrame(frame)
      sizes.disconnect()
      sight.disconnect()
      document.removeEventListener('visibilitychange', run)
    }
  }, [seed, focus, tone])

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 overflow-hidden [mask-image:linear-gradient(to_bottom,black_58%,transparent)] ${className}`}
    >
      <canvas ref={canvasRef} className="absolute inset-0 size-full" />
    </div>
  )
}
