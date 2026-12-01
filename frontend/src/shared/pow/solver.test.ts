import { sha256 } from '@noble/hashes/sha2.js'
import { bytesToHex } from '@noble/hashes/utils.js'
import { describe, expect, it } from 'vitest'
import { searchSolution } from './solver'

const SALT = '4d2105a9823c9cc56fe67865?expires=1796137715&p=join&d=1000&'

function challengeFor(number: number): string {
  return bytesToHex(sha256(new TextEncoder().encode(SALT + number)))
}

describe('proof-of-work solver', () => {
  it('finds the number the server hashed', () => {
    expect(searchSolution(SALT, challengeFor(742), 0, 1, 1000)).toBe(742)
  })

  it('splits the search between workers without gaps', () => {
    const challenge = challengeFor(999)
    const results = [0, 1, 2].map((start) => searchSolution(SALT, challenge, start, 3, 1000))
    expect(results).toEqual([999, null, null])
  })

  it('gives up past the maximum', () => {
    expect(searchSolution(SALT, challengeFor(1001), 0, 1, 1000)).toBeNull()
  })
})
