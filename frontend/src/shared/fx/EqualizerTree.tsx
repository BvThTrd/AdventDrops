import { Vinyl } from './Vinyl'

const BAR_COUNT = 13
const ORNAMENT_COLORS = ['bg-neon', 'bg-gold', 'bg-ink']

const BARS = Array.from({ length: BAR_COUNT }, (_, index) => {
  const center = (BAR_COUNT - 1) / 2
  const distance = Math.abs(index - center) / center
  return {
    height: 16 + (1 - distance) * 78,
    delay: (index * 137) % 900,
    duration: 900 + ((index * 251) % 700),
    ornament: index % 3 === 1 ? ORNAMENT_COLORS[index % ORNAMENT_COLORS.length] : null,
    ornamentAt: 20 + ((index * 31) % 50),
  }
})

export function EqualizerTree({ cover }: { cover?: string | null }) {
  return (
    <div className="relative mx-auto flex w-64 flex-col items-center sm:w-72" aria-hidden="true">
      <Vinyl className="relative z-10 -mb-3 size-14 sm:size-16" cover={cover} />
      <div className="flex h-44 items-end gap-1.5 sm:h-52">
        {BARS.map((bar, index) => (
          <span
            key={index}
            className="eq-bar relative w-3 rounded-full bg-gradient-to-t from-emerald-700 via-mint to-mint/80 sm:w-3.5"
            style={{
              height: `${bar.height}%`,
              animationDelay: `${bar.delay}ms`,
              animationDuration: `${bar.duration}ms`,
            }}
          >
            {bar.ornament && (
              <span
                className={`absolute left-1/2 size-2.5 -translate-x-1/2 rounded-full ${bar.ornament} shadow-[0_0_10px_currentColor]`}
                style={{ bottom: `${bar.ornamentAt}%` }}
              />
            )}
          </span>
        ))}
      </div>
      <span className="mt-1.5 h-5 w-6 rounded-sm bg-gold/70" />
    </div>
  )
}
