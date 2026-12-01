import { expect, test } from './fixtures'

const directory = process.env.SCREENSHOTS_DIR

test.skip(!directory, 'set SCREENSHOTS_DIR to capture screenshots')

test('landing page', async ({ page }, testInfo) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Advent Drops' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${directory}/landing-${testInfo.project.name}.png` })
})
