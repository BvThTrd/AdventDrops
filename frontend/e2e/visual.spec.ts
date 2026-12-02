import type { Page } from '@playwright/test'
import { expect, state, test } from './fixtures'

// Screenshot tour of every screen, for design reviews. Skipped unless SCREENSHOTS_DIR is set.
// TOUR_SONGS (one link per line) swaps the fake songs for real ones; it needs E2E_LIVE_RESOLVER=1.
const directory = process.env.SCREENSHOTS_DIR
const songs = (process.env.TOUR_SONGS ?? '')
  .split(/\s+/)
  .filter(Boolean)
const links = songs.length > 0 ? songs : Array.from({ length: 13 }, (_, index) => `https://www.deezer.com/track/${401 + index}`)

test.skip(!directory, 'set SCREENSHOTS_DIR to capture screenshots')

function montrealDate(daysAgo: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montreal' }).format(new Date(Date.now() - daysAgo * 86_400_000))
}

async function shot(page: Page, name: string, project: string, fullPage = false) {
  await page.mouse.move(1, 1)
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(700)
  await page.screenshot({ path: `${directory}/${name}-${project}.png`, fullPage })
  const viewport = page.viewportSize()
  // A full-page capture under mobile emulation leaves the visual viewport shifted; reapply it.
  if (fullPage && viewport) await page.setViewportSize(viewport)
}

test('creator screens', async ({ page }, testInfo) => {
  test.setTimeout(300_000)
  const project = testInfo.project.name
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Advent Drops' })).toBeVisible()
  await shot(page, '01-landing', project)

  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  await shot(page, '02-joined', project)

  await page.getByRole('link', { name: 'Create a calendar' }).click()
  await shot(page, '03-new-calendar', project)
  await page.getByLabel('Title').fill('Noel chez Kiki')
  await page.getByLabel('From').fill('Kiki')
  await page.getByLabel('Number of days').fill('12')
  await page.getByRole('button', { name: 'Create the calendar' }).click()
  await page.getByLabel('Add songs').fill(links.slice(0, 7).join('\n'))
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect(page.getByText('7/12 songs')).toBeVisible({ timeout: 120_000 })
  await page.reload()
  await expect(page.getByText('7/12 songs')).toBeVisible()
  await page.getByRole('button', { name: /Test Artist|Mariah Carey/ }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, '05-track-editor', project)
  await page.keyboard.press('Escape')
  await shot(page, '04-studio-draft', project)

  await page.getByRole('button', { name: 'Publish' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, '06-publish', project)
  await page.keyboard.press('Escape')

  await shot(page, '04-studio', project, true)

  await page.goto('/my')
  await expect(page.getByText('Noel chez Kiki')).toBeVisible()
  await shot(page, '07-my-calendars', project)

  await page.goto('/privacy')
  await shot(page, '15-privacy', project)
  await page.goto('/no-such-page')
  await shot(page, '16-not-found', project)
})

test('friend screens', async ({ page, browser, baseURL }, testInfo) => {
  test.setTimeout(300_000)
  const project = testInfo.project.name
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const headers = { origin: baseURL ?? '' }
  const created = await page.request.post('/api/calendars', {
    headers,
    data: {
      title: 'Les 24 jours de Camille',
      from_name: 'Kiki',
      message: 'One song a day until Christmas. Some are ours, some are new. Open them in order or catch up on the weekend.',
      start_date: montrealDate(7),
      day_count: 24,
    },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  for (const url of links) {
    const added = await page.request.post(`/api/calendars/${id}/tracks`, { headers, data: { url }, timeout: 60_000 })
    expect(added.status()).toBe(201)
  }
  const published = await page.request.post(`/api/calendars/${id}/publish`, { headers })
  const slug = (await published.json()).calendar.slug as string

  const { viewport, userAgent, deviceScaleFactor, isMobile, hasTouch } = testInfo.project.use
  const context = await browser.newContext({ baseURL, viewport, userAgent, deviceScaleFactor, isMobile, hasTouch, locale: 'en-US', timezoneId: 'America/Montreal' })
  const friend = await context.newPage()
  await friend.goto(`/c/${slug}`)
  await expect(friend.getByRole('heading', { name: 'Les 24 jours de Camille' })).toBeVisible()
  await shot(friend, '08-friend-intro', project, true)
  await friend.getByText('Deezer', { exact: true }).click()
  await friend.getByRole('button', { name: 'Open the calendar' }).click()

  for (const day of [2, 5]) {
    await friend.getByRole('button', { name: `Day ${day}, waiting for you` }).click()
    await friend.getByRole('dialog').click()
    await friend.keyboard.press('Escape')
  }
  await expect(friend.getByRole('button', { name: 'Day 8, ready to open' })).toBeVisible()
  await shot(friend, '09-friend-grid', project, true)

  await friend.getByRole('button', { name: 'Day 12, locked' }).click()
  await friend.waitForTimeout(150)
  await friend.screenshot({ path: `${directory}/10-friend-no-peeking-${project}.png` })

  await friend.getByRole('button', { name: 'Day 8, ready to open' }).click()
  await friend.waitForTimeout(1000)
  await friend.screenshot({ path: `${directory}/11-friend-reveal-${project}.png` })
  await expect(friend.getByRole('link', { name: /Open in Deezer|Search on Deezer/ })).toBeVisible({ timeout: 10_000 })
  await shot(friend, '12-friend-song-card', project)
  await friend.keyboard.press('Escape')

  await friend.getByRole('tab', { name: /My Drops/ }).click()
  await shot(friend, '13-friend-drops', project, true)

  await page.goto(`/studio/${id}/preview?as_of=${montrealDate(3)}`)
  await expect(page.getByRole('heading', { name: 'Les 24 jours de Camille' })).toBeVisible()
  await shot(page, '14-studio-preview', project)
  await context.close()
})
