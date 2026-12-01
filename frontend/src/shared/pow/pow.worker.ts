import { searchSolution } from './solver'

type Job = { salt: string; challenge: string; start: number; step: number; max: number }

self.onmessage = (event: MessageEvent<Job>) => {
  // A dedicated worker hears only its creator (empty origin); refuse anything else.
  if (event.origin !== '' && event.origin !== self.location.origin) return
  const { salt, challenge, start, step, max } = event.data
  self.postMessage(searchSolution(salt, challenge, start, step, max))
}
