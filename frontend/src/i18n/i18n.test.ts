import { describe, expect, it } from 'vitest'
import adminEn from './admin-en.json'
import adminFr from './admin-fr.json'
import en from './en.json'
import fr from './fr.json'

function keysOf(tree: Record<string, unknown>, prefix = ''): string[] {
  return Object.entries(tree)
    .flatMap(([key, value]) =>
      typeof value === 'object' && value !== null
        ? keysOf(value as Record<string, unknown>, `${prefix}${key}.`)
        : [`${prefix}${key}`],
    )
    .sort()
}

describe('translations', () => {
  it('have the same keys in English and French', () => {
    expect(keysOf(fr)).toEqual(keysOf(en))
    expect(keysOf(adminFr)).toEqual(keysOf(adminEn))
  })

  it('have no empty strings', () => {
    for (const tree of [en, fr, adminEn, adminFr]) {
      const empty = keysOf(tree).filter((key) => {
        const value = key.split('.').reduce<unknown>((node, part) => (node as Record<string, unknown>)[part], tree)
        return typeof value === 'string' && value.trim() === ''
      })
      expect(empty).toEqual([])
    }
  })
})
