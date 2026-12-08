import { randomBytes, randomInt } from 'node:crypto'
import { ALPHABET, checkChar } from '../src/shared/inviteCode'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function base32(bytes: Uint8Array): string {
  let bits = 0
  let value = 0
  let output = ''
  for (const byte of bytes) {
    value = (value << 8) | byte
    bits += 8
    while (bits >= 5) {
      output += BASE32.charAt((value >>> (bits - 5)) & 31)
      bits -= 5
    }
  }
  return bits > 0 ? output + BASE32.charAt((value << (5 - bits)) & 31) : output
}

export function randomInviteCode(prefix = 'NOEL'): string {
  const body = Array.from({ length: 16 }, () => ALPHABET.charAt(randomInt(32))).join('')
  return [prefix, ...(body.match(/.{4}/g) ?? []), checkChar(body)].join('-')
}

/**
 * Throwaway values for one test run. The config module also loads inside every worker,
 * so values are generated once in the main process and inherited through the environment.
 */
export function ensureE2ESecrets(port: number): Record<string, string> {
  const env = process.env
  env.E2E_PORT ??= String(port)
  env.E2E_ADMIN_PASSWORD ??= randomBytes(12).toString('base64url')
  env.E2E_TOTP_SECRET ??= base32(randomBytes(20))
  env.E2E_INVITE_CODE ??= randomInviteCode()
  env.E2E_FRIEND_INVITE_CODE ??= randomInviteCode()
  return {
    E2E_PORT: env.E2E_PORT,
    E2E_ADMIN_PASSWORD: env.E2E_ADMIN_PASSWORD,
    E2E_TOTP_SECRET: env.E2E_TOTP_SECRET,
    E2E_INVITE_CODE: env.E2E_INVITE_CODE,
    E2E_FRIEND_INVITE_CODE: env.E2E_FRIEND_INVITE_CODE,
  }
}
