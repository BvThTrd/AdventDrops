/** The Advent Drops mark: an eighth note whose head is the day's drop, in holly. */
export function LogoMark({ className = '' }: { className?: string }) {
  return (
    <svg viewBox="13 8 38 49" className={className} aria-hidden="true">
      <g transform="translate(-2.5 -1.5)">
        <path fill="currentColor" d="M35 11h5v26h-5z" />
        <path
          fill="currentColor"
          d="M40 11c5.2 2.9 11.6 7 11.6 15.4 0 3.6-1.3 6.4-3.3 8.8.9-3.4.4-6.8-2-9.3-1.8-1.9-3.9-3.1-6.3-3.6z"
        />
        <path
          className="logo-drop"
          transform="translate(26.3 47.6) rotate(40)"
          d="M0-19C3.4-12.6 9-7.6 9 0A9 9 0 1 1-9 0C-9-7.6-3.4-12.6 0-19Z"
        />
      </g>
    </svg>
  )
}
