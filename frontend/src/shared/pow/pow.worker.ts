import { searchSolution } from './solver'

type Job = { salt: string; challenge: string; start: number; step: number; max: number }

self.onmessage = (event: MessageEvent<Job>) => {
  const { salt, challenge, start, step, max } = event.data
  self.postMessage(searchSolution(salt, challenge, start, step, max))
}
