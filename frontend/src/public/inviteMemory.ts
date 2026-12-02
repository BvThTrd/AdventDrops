import { parseInviteCode } from '../shared/inviteCode'

const KEY = 'ad:invite'

/** The creator's own invite code, kept so this browser can sign its owner back in by itself. */
export function rememberedInvite(): string | null {
  try {
    const value = window.localStorage.getItem(KEY)
    return value && parseInviteCode(value) ? value : null
  } catch {
    return null
  }
}

export function rememberInvite(code: string): void {
  try {
    window.localStorage.setItem(KEY, code)
  } catch {
    // Private browsing can refuse storage; the session cookie still signs this browser in.
  }
}

export function forgetInvite(): void {
  try {
    window.localStorage.removeItem(KEY)
  } catch {
    // Nothing was stored if storage is refused.
  }
}
