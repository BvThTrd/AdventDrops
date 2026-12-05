import { describe, expect, it } from 'vitest'
import { documentTitle } from './useDocumentTitle'

const DOT = String.fromCharCode(0xb7)

describe('tab titles', () => {
  it('name the view, then what it belongs to', () => {
    expect(documentTitle('My Drops (3)', 'Les 24 jours de Michelle')).toBe(`My Drops (3) ${DOT} Les 24 jours de Michelle`)
  })

  it('fall back to the brand when there is no context', () => {
    expect(documentTitle('Privacy')).toBe(`Privacy ${DOT} Advent Drops`)
    expect(documentTitle(null)).toBe('Advent Drops')
    expect(documentTitle('  ', null)).toBe('Advent Drops')
  })
})
