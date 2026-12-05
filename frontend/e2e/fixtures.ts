import { test as base, expect, type Page } from '@playwright/test'

export type E2EState = {
  adminPassword: string
  totpSecret: string
  inviteCode: string
  /** A second person's invite, for calendars that one creator sends another. */
  friendInviteCode: string
}

export function state(): E2EState {
  const env = process.env
  return {
    adminPassword: env.E2E_ADMIN_PASSWORD ?? '',
    totpSecret: env.E2E_TOTP_SECRET ?? '',
    inviteCode: env.E2E_INVITE_CODE ?? '',
    friendInviteCode: env.E2E_FRIEND_INVITE_CODE ?? '',
  }
}

/** Every test fails on a Content-Security-Policy violation or an uncaught page error. */
export const test = base.extend<{ pageProblems: string[] }>({
  pageProblems: [
    async ({ page }, use) => {
      const problems: string[] = []
      page.on('console', (message) => {
        if (message.type() === 'error' && /Content Security Policy/i.test(message.text())) {
          problems.push(message.text())
        }
      })
      page.on('pageerror', (error) => problems.push(error.message))
      await use(problems)
      expect(problems).toEqual([])
    },
    { auto: true },
  ],
})

/**
 * How far the page reaches past the right edge of the screen, in CSS pixels. A phone widens its
 * layout to hold anything too wide, and window.innerWidth grows with it, so measure against the
 * device's own width.
 */
export async function overflowOf(page: Page): Promise<number> {
  const width = await page.evaluate(() => document.documentElement.scrollWidth)
  return width - (page.viewportSize()?.width ?? 0)
}

export { expect }
