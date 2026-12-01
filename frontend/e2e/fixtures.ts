import { test as base, expect } from '@playwright/test'
import { readFileSync } from 'node:fs'

export type E2EState = {
  baseUrl: string
  adminPath: string
  adminPassword: string
  totpSecret: string
  inviteCode: string
  inviteLink: string
}

export function state(): E2EState {
  return JSON.parse(readFileSync('e2e/.state.json', 'utf8')) as E2EState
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
