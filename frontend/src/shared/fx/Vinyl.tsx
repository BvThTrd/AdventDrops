type VinylProps = {
  className?: string
  cover?: string | null
  spinning?: boolean
}

export function Vinyl({ className = '', cover, spinning = true }: VinylProps) {
  return (
    <div
      className={`vinyl ${className}`}
      style={spinning ? undefined : { animationPlayState: 'paused' }}
      aria-hidden="true"
    >
      <div className="vinyl-label" style={cover ? { backgroundImage: `url("${cover}")` } : undefined} />
    </div>
  )
}
