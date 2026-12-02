import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { ApiError } from '../shared/api'
import { errorText } from './errorText'
import { describeError } from './session'

const t = ((key: string, options?: Record<string, string>) =>
  options ? `${key}|${options.expected}|${options.actual}` : key) as unknown as TFunction

describe('a site opened at another address than PUBLIC_BASE_URL', () => {
  const error = new ApiError(403, 'wrong_base_url', '', { expected: 'http://drops.example.com' })

  it('names both addresses instead of a generic error', () => {
    const expected = `errors.wrongBaseUrl|http://drops.example.com|${window.location.origin}`
    expect(errorText(error, t)).toBe(expected)
    expect(describeError(error, t)).toBe(expected)
  })

  it('keeps real cross-site refusals generic', () => {
    expect(describeError(new ApiError(403, 'bad_origin', '', {}), t)).toBe('errors.generic')
  })
})
