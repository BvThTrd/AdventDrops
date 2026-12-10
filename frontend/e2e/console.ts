import type { Page } from '@playwright/test'
import { expect, state } from './fixtures'
import { totp } from './totp'

const PERIOD = 30_000

/**
 * Signs in to the admin console. Each authenticator code works once, so the phone project starts
 * with the next code. If another test of this run already spent it, wait for a new 30-second window
 * and take the code after it, which no sign-in can have used yet.
 */
export async function signInToConsole(page: Page, project: string) {
  const submit = async (step: number) => {
    await page.getByLabel('Password').fill(state().adminPassword)
    await page.getByLabel('Authenticator code').fill(totp(state().totpSecret, step))
    const [response] = await Promise.all([
      page.waitForResponse((answer) => answer.url().endsWith('/api/admin/login')),
      page.getByRole('button', { name: 'Sign in' }).click(),
    ])
    return response.ok()
  }
  if (!(await submit(project === 'phone' ? 1 : 0))) {
    await page.waitForTimeout(PERIOD - (Date.now() % PERIOD) + 250)
    if (!(await submit(1))) throw new Error('the console refused a fresh code')
  }
  // The console opens on its Dashboard tab.
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
}
