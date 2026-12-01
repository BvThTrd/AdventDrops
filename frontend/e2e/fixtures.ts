import { test as base, expect } from '@playwright/test'

export type E2EState = {
  adminPath: string
  adminPassword: string
  totpSecret: string
  inviteCode: string
}

export function state(): E2EState {
  const env = process.env
  return {
    adminPath: env.E2E_ADMIN_PATH ?? '',
    adminPassword: env.E2E_ADMIN_PASSWORD ?? '',
    totpSecret: env.E2E_TOTP_SECRET ?? '',
    inviteCode: env.E2E_INVITE_CODE ?? '',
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

export { expect }
