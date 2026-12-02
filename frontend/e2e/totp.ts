import { createHmac } from 'node:crypto'

const BASE32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'

function decode(secret: string): Buffer {
  let bits = 0
  let value = 0
  const bytes: number[] = []
  for (const char of secret.toUpperCase().replace(/=+$/, '')) {
    value = (value << 5) | BASE32.indexOf(char)
    bits += 5
    if (bits >= 8) {
      bits -= 8
      bytes.push((value >>> bits) & 0xff)
      value &= (1 << bits) - 1
    }
  }
  return Buffer.from(bytes)
}

/** RFC 6238 code (SHA-1, 6 digits, 30 seconds), `steps` periods from now. */
export function totp(secret: string, steps = 0): string {
  const counter = Math.floor(Date.now() / 30_000) + steps
  const message = Buffer.alloc(8)
  message.writeBigUInt64BE(BigInt(counter))
  const digest = createHmac('sha1', decode(secret)).update(message).digest()
  const offset = (digest[digest.length - 1] ?? 0) & 0x0f
  const binary =
    (((digest[offset] ?? 0) & 0x7f) << 24) |
    ((digest[offset + 1] ?? 0) << 16) |
    ((digest[offset + 2] ?? 0) << 8) |
    (digest[offset + 3] ?? 0)
  return String(binary % 1_000_000).padStart(6, '0')
}
