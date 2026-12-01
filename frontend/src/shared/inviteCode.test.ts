import { describe, expect, it } from 'vitest'
import { ALPHABET, checkChar, codeState, parseInviteCode } from './inviteCode'
import vectors from './invite-vectors.json'

describe('invite codes (same vectors as the server tests)', () => {
  it.each(vectors.valid)('accepts $raw', (vector) => {
    expect(parseInviteCode(vector.raw)).toEqual({
      prefix: vector.prefix,
      body: vector.body,
      display: vector.display,
    })
  })

  it.each(vectors.invalid)('rejects "%s"', (raw) => {
    expect(parseInviteCode(raw)).toBeNull()
  })

  it('catches every single-character typo', () => {
    const body = '7K3Q9TFDM2RW4HJP'
    const tail = body + checkChar(body)
    for (let position = 0; position < tail.length; position++) {
      for (const replacement of ALPHABET) {
        if (replacement === tail[position]) continue
        const typo = tail.slice(0, position) + replacement + tail.slice(position + 1)
        expect(parseInviteCode(typo)).toBeNull()
      }
    }
  })

  it('reports typing progress', () => {
    expect(codeState('')).toBe('empty')
    expect(codeState('NOEL-7K3Q')).toBe('incomplete')
    expect(codeState('NOEL-7K3Q-9TFD-M2RW-4HJP-B')).toBe('typo')
    expect(codeState('NOEL-7K3Q-9TFD-M2RW-4HJP-A')).toBe('valid')
  })
})
