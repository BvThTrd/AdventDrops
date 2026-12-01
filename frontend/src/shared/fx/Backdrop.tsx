import { Snow } from './Snow'

export function Backdrop({ snow = true }: { snow?: boolean }) {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 overflow-hidden" aria-hidden="true">
      <div className="aurora -left-1/4 -top-1/4 h-[70vh] w-[70vw] bg-[radial-gradient(closest-side,rgb(255_61_90/0.55),transparent)]" />
      <div
        className="aurora -bottom-1/4 -right-1/4 h-[75vh] w-[75vw] bg-[radial-gradient(closest-side,rgb(34_227_160/0.45),transparent)]"
        style={{ animationDelay: '-12s' }}
      />
      {snow && <Snow />}
    </div>
  )
}
