const WAVE = 'M6 30H24L27 25L30 30H38L42 9L47 51L51 30H58L60.5 23.5L63 34L65 30H97'
const LOOP = 'M97 28C92 20 84 10.5 77 10.5C71 10.5 68.5 16.5 71.5 21.5C74.5 26.5 86 28.5 97 29.5'
const TAIL = 'M98 33L89 51L93.4 48.6L95.6 53.6L100.6 34'

function Half() {
  return (
    <>
      <g className="logo-wave">
        <path d={WAVE} />
      </g>
      <path d={LOOP} />
      <path d={TAIL} />
    </>
  )
}

/** The wave bow: one red line that beats like a pulse and ties a bow in the middle, the day's song as a gift. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="0 0 200 60" className={className} aria-hidden="true">
      <g className="logo-line" fill="none" strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round">
        <g>
          <Half />
        </g>
        <g transform="translate(200 0) scale(-1 1)">
          <Half />
        </g>
        <circle cx="100" cy="29.5" r="3.6" />
      </g>
    </svg>
  )
}
