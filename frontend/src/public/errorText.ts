import type { TFunction } from 'i18next'
import { ApiError } from '../shared/api'

const KNOWN_CODES = new Set([
  'resolve_not_a_link',
  'resolve_not_a_track',
  'resolve_unknown_platform',
  'resolve_amazon_source',
  'resolve_not_found',
  'resolve_quota',
  'too_many_tracks',
  'already_added',
  'invite_used_up',
  'no_invite',
  'no_session',
  'bad_link',
  'bad_order',
  'disabled',
  'not_found',
  'invalid_request',
  'not_open',
  'no_song',
  'rate_limited',
])

/** The site works only at the address it was set up for; say which one, so the admin can fix it. */
export function wrongAddressText(error: ApiError, t: TFunction): string {
  return t('errors.wrongBaseUrl', { expected: String(error.body.expected ?? ''), actual: window.location.origin })
}

export function errorText(error: unknown, t: TFunction): string {
  if (error instanceof ApiError) {
    if (error.code === 'wrong_base_url') return wrongAddressText(error, t)
    if (error.code === 'locked') {
      const seconds = Number(error.body.retry_after ?? 60)
      return t('errors.locked', { minutes: Math.max(1, Math.ceil(seconds / 60)) })
    }
    if (KNOWN_CODES.has(error.code)) return t(`errors.codes.${error.code}`)
    return t('errors.generic')
  }
  if (error instanceof TypeError) return t('errors.network')
  return t('errors.generic')
}
