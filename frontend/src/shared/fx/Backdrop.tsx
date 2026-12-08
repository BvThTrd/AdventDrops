import { Snow } from './Snow'

export function Backdrop() {
  return (
    <div className="pointer-events-none fixed inset-0 -z-10 bg-black" aria-hidden="true">
      <Snow />
    </div>
  )
}
