import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react'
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
  spread: number
  power: number
  strike: number
  period: number
  phase: number
  gradient: string
}

const WARM: Rgb = [255, 228, 180]
const RED: Rgb = [255, 90, 100]
const GREEN: Rgb = [79, 214, 140]
const GOLD: Rgb = [255, 212, 121]
const SOURCE_DEPTH = 0.06
const PEAK = 0.46
const CONVERGE_MS = 1700
const PROFILE = [0, 0.06, 0.12, 0.2, 0.3, 0.42, 0.55, 0.7, 0.85, 1]

function smoothstep(edge0: number, edge1: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/**
 * A cone as an angular gradient around its lens: a soft-edged body and a hotter core that turns
 * nearly white. The browser draws it, so it stays smooth at any resolution.
 */
function coneGradient(gel: Rgb, spread: number, whiteCore: number): string {
  const offsets = [...PROFILE.slice(1).reverse().map((u) => -u), ...PROFILE]
  const stops = offsets.map((u) => {
    const across = Math.abs(u)
    const alpha = PEAK * (0.62 * smoothstep(1, 0.45, across) + 0.38 * Math.exp(-((across / 0.2) ** 2)))
    const white = whiteCore * Math.exp(-((across / 0.16) ** 2))
    const [red, green, blue] = gel.map((channel) => Math.round(channel + (255 - channel) * white))
    return `rgb(${red} ${green} ${blue} / ${alpha.toFixed(3)}) ${((u + 1) * spread).toFixed(3)}deg`
  })
  return `conic-gradient(from ${180 - spread}deg at 50% 0%, ${stops.join(', ')}, transparent ${(2 * spread).toFixed(3)}deg)`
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
  return stations.map((station, index) => {
    const gel = gels[index] ?? WARM
    return {
      ...station,
      period: (focus === 'center' ? 9_000 : 21_000) + random() * 9_000,
      phase: random(),
      gradient: coneGradient(gel, station.spread, gel === RED || gel === GREEN ? 0.45 : 0.8),
    }
  })
}

const degrees = (radians: number) => (radians * 180) / Math.PI

/** The rotation that points a beam hanging from (x, y) at (targetX, targetY); CSS turns clockwise. */
function aimAt(x: number, y: number, targetX: number, targetY: number): number {
  return -degrees(Math.atan2(targetX - x, targetY - y))
}

function beamStyle(fixture: Fixture, focus: Focus, width: number, height: number): CSSProperties {
  const x = fixture.sourceX * width
  const y = -SOURCE_DEPTH * height
  const targetX = fixture.targetX * width
  const targetY = fixture.targetY * height
  const aim = aimAt(x, y, targetX, targetY)
  const reach = ((height - y) / Math.max(Math.cos((aim * Math.PI) / 180), 0.3)) * 1.05
  const span = 2 * reach * Math.tan((fixture.spread * Math.PI) / 180) * 1.1 + 8
  const distance = Math.hypot(targetX - x, targetY - y)
  const pan = focus === 'center' ? CONVERGE_MS : -fixture.phase * fixture.period
  return {
    left: `${fixture.sourceX * 100}%`,
    top: y,
    width: span,
    height: reach,
    marginLeft: -span / 2,
    backgroundImage: fixture.gradient,
    '--aim': `${aim.toFixed(2)}deg`,
    '--from': `${aimAt(x, y, fixture.fromX * width, fixture.fromY * height).toFixed(2)}deg`,
    '--sweep': `${degrees(Math.atan((fixture.sweep * width) / distance)).toFixed(2)}deg`,
    '--power': fixture.power,
    '--strike': `${fixture.strike}ms`,
    '--pan-duration': `${Math.round(fixture.period)}ms`,
    '--pan-delay': `${Math.round(pan)}ms`,
  } as CSSProperties
}

/** Follow spots hung just above the page and panned slowly; the cones are drawn by the browser, not painted. */
export function StageLights({ seed = 'stage', focus = 'title', tone = 'stage', className = '' }: Props) {
  const wrapperRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)
  const fixtures = useMemo(() => rig(focus, tone, seededRandom(`${seed}:${focus}:${tone}`)), [seed, focus, tone])

  useEffect(() => {
    const wrapper = wrapperRef.current
    if (!wrapper) return
    const measure = () => {
      const width = Math.round(wrapper.clientWidth)
      const height = Math.round(wrapper.clientHeight)
      setSize((current) => (current && current.width === width && current.height === height ? current : { width, height }))
    }
    const sizes = new ResizeObserver(measure)
    sizes.observe(wrapper)
    measure()
    return () => sizes.disconnect()
  }, [])

  return (
    <div
      ref={wrapperRef}
      aria-hidden="true"
      className={`pointer-events-none absolute inset-x-0 top-0 isolate overflow-hidden [mask-image:linear-gradient(to_bottom,black_58%,transparent)] ${className}`}
    >
      {size &&
        fixtures.map((fixture, index) => (
          <span
            key={index}
            className={`stage-beam ${focus === 'center' ? 'stage-beam-converge' : ''}`}
            style={beamStyle(fixture, focus, size.width, size.height)}
          />
        ))}
    </div>
  )
}
