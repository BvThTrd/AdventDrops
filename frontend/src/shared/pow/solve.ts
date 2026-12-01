import type { Challenge, PowSolution } from './solver'

export type { Challenge, PowSolution }

const MAX_WORKERS = 4

/** Splits the search across a few workers so the page stays responsive. */
export async function solveChallenge(challenge: Challenge): Promise<PowSolution> {
  const count = Math.max(1, Math.min(MAX_WORKERS, navigator.hardwareConcurrency || 2))
  const workers = Array.from(
    { length: count },
    () => new Worker(new URL('./pow.worker.ts', import.meta.url), { type: 'module' }),
  )
  try {
    const number = await new Promise<number>((resolve, reject) => {
      let exhausted = 0
      workers.forEach((worker, index) => {
        worker.onmessage = (event: MessageEvent<number | null>) => {
          if (event.data !== null) {
            resolve(event.data)
          } else if (++exhausted === workers.length) {
            reject(new Error('proof of work: no solution'))
          }
        }
        worker.onerror = () => reject(new Error('proof of work: worker failed'))
        worker.postMessage({
          salt: challenge.salt,
          challenge: challenge.challenge,
          start: index,
          step: workers.length,
          max: challenge.maxnumber,
        })
      })
    })
    return {
      algorithm: challenge.algorithm,
      challenge: challenge.challenge,
      number,
      salt: challenge.salt,
      signature: challenge.signature,
    }
  } finally {
    workers.forEach((worker) => worker.terminate())
  }
}
