import { useId, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CheckIcon } from '../../shared/ui/icons'
import { SCORES, type SaveState, type Score } from './scores'

function Disc() {
  return <circle className="face-disc" cx="20" cy="20" r="14.5" />
}

function FaceLines({ score }: { score: Exclude<Score, 5> }) {
  switch (score) {
    case 1:
      return (
        <>
          <g className="face-act">
            <Disc />
            <path className="face-ink" d="M12.8 15.6 15.8 17.2 12.8 18.8M27.2 15.6 24.2 17.2 27.2 18.8" />
            <path className="face-ink face-chatter" d="M14 25 16 23.4 18 25 20 23.4 22 25 24 23.4 26 25" />
          </g>
          <path className="face-extra face-ink" d="M33.5 3.2v7.6M30.2 5.1l6.6 3.8M30.2 8.9l6.6-3.8" />
        </>
      )
    case 2:
      return (
        <g className="face-act">
          <Disc />
          <path className="face-ink" d="M12.5 15.4h4.6M22.9 15.4h4.6" />
          <g className="face-glance">
            <circle className="face-dot" cx="15.7" cy="17.8" r="1.35" />
            <circle className="face-dot" cx="26.1" cy="17.8" r="1.35" />
          </g>
          <path className="face-ink" d="M14.6 25.7 25.4 24.3" />
        </g>
      )
    case 3:
      return (
        <g className="face-act">
          <Disc />
          <g className="face-blink">
            <circle className="face-dot" cx="15" cy="16.8" r="1.7" />
            <circle className="face-dot" cx="25" cy="16.8" r="1.7" />
          </g>
          <path className="face-ink" d="M14 23.4q6 5.2 12 0" />
        </g>
      )
    case 4:
      return (
        <>
          <g className="face-act">
            <Disc />
            <path className="face-ink" d="M12.6 17.6q2.4-3.4 4.8 0M22.6 17.6q2.4-3.4 4.8 0" />
            <path className="face-ink face-mouth" d="M13.2 22.2h13.6q-.4 7.4-6.8 7.4t-6.8-7.4z" />
          </g>
          <g className="face-extra face-note">
            <path className="face-ink" d="M34 10.6V3.4q2.9.8 2.8 3.6" />
            <ellipse className="face-dot" cx="32.4" cy="10.8" rx="1.8" ry="1.4" />
          </g>
        </>
      )
  }
}

function Flame({ id }: { id: string }) {
  return (
    <>
      <defs>
        <linearGradient id={`${id}-fire`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#c8102e" />
          <stop offset="0.42" stopColor="#ff5a64" />
          <stop offset="1" stopColor="#ffb35c" />
        </linearGradient>
        <linearGradient id={`${id}-core`} x1="0" y1="1" x2="0" y2="0">
          <stop offset="0" stopColor="#fff6e0" />
          <stop offset="1" stopColor="#ffd479" />
        </linearGradient>
      </defs>
      <g className="face-act">
        <path
          className="flame-outer"
          fill={`url(#${id}-fire)`}
          d="M20 3.6c1.6 5.6 8.6 9 8.6 18.6 0 7.4-3.9 12.8-8.6 12.8s-8.6-5.4-8.6-12.4c0-5 3-8 4.6-11.6.8 3 2 4.9 3.5 5.6-.6-4.5-.6-8.9.5-13z"
        />
        <path
          className="flame-inner"
          fill={`url(#${id}-core)`}
          d="M20 19.2c2 3.4 4.6 5.4 4.6 9.3 0 3-2.1 5-4.6 5s-4.6-2-4.6-5c0-3 2.6-5.5 4.6-9.3z"
        />
      </g>
      <g className="face-extra flame-embers">
        <circle cx="13.2" cy="9.6" r="0.9" />
        <circle cx="27" cy="7.8" r="0.8" />
        <circle cx="21.6" cy="2.2" r="0.7" />
      </g>
    </>
  )
}

/** One score as a line face, like the icon set; the chosen face turns solid and the flame catches fire. */
export function RatingFace({ score, on = false, live = false, className = '' }: { score: Score; on?: boolean; live?: boolean; className?: string }) {
  const id = useId().replace(/[^\w-]/g, '')
  return (
    <svg
      viewBox="0 0 40 40"
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      className={`face face-${score} ${on ? 'face-on' : ''} ${live ? 'face-live' : ''} ${className}`}
    >
      {score === 5 ? <Flame id={id} /> : <FaceLines score={score} />}
    </svg>
  )
}

export type RatingProps = {
  value: Score | null
  state: SaveState
  message: string | null
  onRate: (score: Score) => void
}

export function RatingFaces({ value, state, message, onRate }: RatingProps) {
  const { t } = useTranslation()
  const name = useId()
  const [pointed, setPointed] = useState<Score | null>(null)
  const shown = pointed ?? value
  const caption = shown === null ? t('rating.prompt') : t(`rating.labels.${shown}`)

  return (
    <fieldset className="rating">
      <legend className="type-meta">{t('rating.legend')}</legend>
      <div className="-ml-2 mt-2 flex flex-wrap items-center gap-0.5 sm:gap-1.5" onMouseLeave={() => setPointed(null)}>
        {SCORES.map((score) => (
          <label
            key={score}
            className="rating-option"
            onMouseEnter={() => setPointed(score)}
            onFocus={() => setPointed(score)}
            onBlur={() => setPointed(null)}
          >
            <input
              type="radio"
              name={name}
              value={score}
              checked={value === score}
              onChange={() => onRate(score)}
              className="sr-only"
            />
            <RatingFace score={score} on={value === score} live className="size-10" />
            <span className="sr-only">{t('rating.option', { score, label: t(`rating.labels.${score}`) })}</span>
          </label>
        ))}
      </div>
      <div className="mt-1 flex min-h-6 flex-wrap items-center justify-between gap-x-4 text-sm">
        <span aria-hidden="true" className={`font-semibold ${shown === null ? 'text-mute' : 'text-ink'}`}>
          {caption}
        </span>
        <span role="status" className="inline-flex items-center gap-1.5 text-mute">
          {state === 'saved' && (
            <>
              <CheckIcon size={15} />
              {t('rating.saved')}
            </>
          )}
        </span>
      </div>
      <p role="alert" className="text-sm text-alert empty:hidden">
        {message}
      </p>
    </fieldset>
  )
}
