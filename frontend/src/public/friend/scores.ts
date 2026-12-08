export const SCORES = [1, 2, 3, 4, 5] as const
export type Score = (typeof SCORES)[number]
export type SaveState = 'idle' | 'saving' | 'saved' | 'failed'

export function isScore(value: unknown): value is Score {
  return SCORES.some((score) => score === value)
}
