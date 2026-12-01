export const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'
const BODY_LENGTH = 16
const TAIL_LENGTH = BODY_LENGTH + 1
const MAX_PREFIX_LENGTH = 10
const ALIASES: Record<string, string> = { I: '1', L: '1', O: '0' }

export type ParsedCode = { prefix: string; body: string; display: string }
export type CodeState = 'empty' | 'incomplete' | 'typo' | 'valid'

export function checkChar(body: string): string {
  let total = 0
  let factor = 2
  for (let index = body.length - 1; index >= 0; index--) {
    const addend = factor * ALPHABET.indexOf(body.charAt(index))
    total += Math.floor(addend / 32) + (addend % 32)
    factor = factor === 2 ? 1 : 2
  }
  return ALPHABET.charAt((32 - (total % 32)) % 32)
}

function clean(raw: string): string {
  return raw.replace(/[^A-Za-z0-9]/g, '').toUpperCase()
}

export function parseInviteCode(raw: string): ParsedCode | null {
  const cleaned = clean(raw)
  if (cleaned.length < TAIL_LENGTH || cleaned.length > TAIL_LENGTH + MAX_PREFIX_LENGTH) return null
  const prefix = cleaned.slice(0, -TAIL_LENGTH)
  const tail = [...cleaned.slice(-TAIL_LENGTH)].map((char) => ALIASES[char] ?? char).join('')
  if (prefix && !/^[A-Z]{2,10}$/.test(prefix)) return null
  if ([...tail].some((char) => !ALPHABET.includes(char))) return null
  const body = tail.slice(0, BODY_LENGTH)
  if (checkChar(body) !== tail.charAt(BODY_LENGTH)) return null
  const groups = body.match(/.{4}/g) ?? []
  return { prefix, body, display: [...(prefix ? [prefix] : []), ...groups, checkChar(body)].join('-') }
}

export function codeState(raw: string): CodeState {
  const length = clean(raw).length
  if (length === 0) return 'empty'
  if (length < TAIL_LENGTH) return 'incomplete'
  return parseInviteCode(raw) ? 'valid' : 'typo'
}
