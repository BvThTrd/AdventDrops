import { expect, test } from './fixtures'

const directory = process.env.SCREENSHOTS_DIR

test.skip(!directory, 'set SCREENSHOTS_DIR to capture screenshots')

test('landing page', async ({ page }, testInfo) => {
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Advent Drops' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: `${directory}/landing-${testInfo.project.name}.png` })
})

test('studio, track editor and publish dialog', async ({ page }, testInfo) => {
  const { inviteCode } = await import('./fixtures').then((module) => module.state())
  await page.goto(`/join#${inviteCode}`)
  await page.getByRole('link', { name: 'Create a calendar' }).click()
  await page.getByLabel('Title').fill('Noel chez Kiki')
  await page.getByLabel('From').fill('Kiki')
  await page.getByLabel('Number of days').fill('6')
  await page.getByRole('button', { name: 'Create the calendar' }).click()
  await page.getByLabel('Add songs').fill(['201', '202', '203', '204'].map((id) => `https://www.deezer.com/track/${id}`).join('\n'))
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect(page.getByText('4/6 songs')).toBeVisible()
  const name = testInfo.project.name
  await page.screenshot({ path: `${directory}/studio-${name}.png`, fullPage: true })
  await page.getByRole('button', { name: /^E2E Song 201 Test Artist/ }).click()
  await page.screenshot({ path: `${directory}/track-editor-${name}.png` })
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.screenshot({ path: `${directory}/publish-${name}.png` })
})
