import { sha256 } from '@noble/hashes/sha2.js'

export type Challenge = {
  algorithm: string
  challenge: string
  maxnumber: number
  salt: string
  signature: string
}

export type PowSolution = {
  algorithm: string
  challenge: string
  number: number
  salt: string
  signature: string
}

function hexToBytes(hex: string): Uint8Array {
  const bytes = new Uint8Array(hex.length / 2)
  for (let index = 0; index < bytes.length; index++) {
    bytes[index] = parseInt(hex.slice(index * 2, index * 2 + 2), 16)
  }
  return bytes
}

function sameBytes(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  for (let index = 0; index < left.length; index++) {
    if (left[index] !== right[index]) return false
  }
  return true
}

/** Finds n with sha256(salt + n) == challenge, scanning start, start + step, ... up to max. */
export function searchSolution(
  salt: string,
  challengeHex: string,
  start: number,
  step: number,
  max: number,
): number | null {
  const target = hexToBytes(challengeHex)
  const saltBytes = new TextEncoder().encode(salt)
  const buffer = new Uint8Array(saltBytes.length + 16)
  buffer.set(saltBytes)
  for (let candidate = start; candidate <= max; candidate += step) {
    const digits = String(candidate)
    for (let index = 0; index < digits.length; index++) {
      buffer[saltBytes.length + index] = digits.charCodeAt(index)
    }
    if (sameBytes(sha256(buffer.subarray(0, saltBytes.length + digits.length)), target)) {
      return candidate
    }
  }
  return null
}
