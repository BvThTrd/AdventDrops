import type { Page } from '@playwright/test'
import { expect, state, test } from './fixtures'
import { signInToConsole } from './console'

// Screenshot tour of every screen, for design reviews. Skipped unless SCREENSHOTS_DIR is set.
// TOUR_SONGS (one link per line) swaps the fake songs for real ones; it needs E2E_LIVE_RESOLVER=1.
const directory = process.env.SCREENSHOTS_DIR
const songs = (process.env.TOUR_SONGS ?? '')
  .split(/\s+/)
  .filter(Boolean)
const links = songs.length > 0 ? songs : Array.from({ length: 13 }, (_, index) => `https://www.deezer.com/track/${401 + index}`)

test.skip(!directory, 'set SCREENSHOTS_DIR to capture screenshots')

const RATINGS = ['1 out of 5: Not my thing', '2 out of 5: Meh', '3 out of 5: Nice', '4 out of 5: Love it', '5 out of 5: Fire']
// Scores from four more friends, by day, so the studio shows a believable spread.
const CROWD: Record<number, number>[] = [
  { 1: 4, 2: 5, 3: 3, 4: 4, 5: 2, 6: 5, 7: 4, 8: 5 },
  { 1: 5, 2: 4, 3: 2, 4: 5, 6: 4, 8: 5 },
  { 1: 3, 2: 5, 4: 4, 5: 1, 6: 5, 7: 3 },
  { 2: 4, 3: 3, 5: 2, 7: 5, 8: 4 },
]
// Days opened by friends who listened without rating, so opens outnumber ratings like in a real week.
const LISTENERS: number[][] = [
  [1, 2, 3, 4, 5, 6, 7, 8],
  [1, 2, 3, 4, 6, 7, 8],
  [1, 2, 4, 5, 8],
  [1, 2, 3],
  [1, 8],
  [2, 3, 4, 5, 6, 7, 8],
]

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
  await page.getByLabel('Title').fill('Noel chez John')
  await page.getByLabel('From').fill('John')
  await page.getByLabel('Number of days').fill('12')
  await page.getByRole('button', { name: 'Create the calendar' }).click()
  // Each lookup is held a moment, to see the paste box while it searches.
  await page.route('**/api/calendars/*/tracks', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 2500))
    await route.continue()
  })
  await page.getByLabel('Add songs').fill(links.slice(0, 7).join('\n'))
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect(page.getByRole('button', { name: 'Finding songs...' })).toBeVisible()
  await page.evaluate(() => document.fonts.ready)
  await page.locator('form').filter({ has: page.getByLabel('Add songs') }).screenshot({ path: `${directory}/04b-paste-searching-${project}.png` })
  // Lets the lookups already held finish before the rest go straight through.
  await page.unrouteAll({ behavior: 'wait' })
  await expect(page.getByText('7/12 songs')).toBeVisible({ timeout: 120_000 })
  await page.reload()
  await expect(page.getByText('7/12 songs')).toBeVisible()
  await shot(page, '04a-studio-header', project)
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
  await expect(page.getByText('Noel chez John').first()).toBeVisible()
  await shot(page, '07-my-calendars', project)
  await page.getByRole('listitem').filter({ hasText: 'Noel chez John' }).first().getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByText('No opens yet.', { exact: false })).toBeVisible()
  await shot(page, '07b-stats-empty', project)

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
      title: 'Les 24 jours de Michelle',
      from_name: 'John',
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
  await expect(friend.getByRole('heading', { name: 'Les 24 jours de Michelle' })).toBeVisible()
  await shot(friend, '08-friend-intro', project, true)
  await friend.getByText('Deezer', { exact: true }).click()
  await shot(friend, '08b-friend-intro-picked', project)
  await friend.getByRole('button', { name: 'Open the calendar' }).click()

  for (const [day, rating] of [[2, '4 out of 5: Love it'], [5, '2 out of 5: Meh']] as const) {
    await friend.getByRole('button', { name: `Day ${day}, waiting for you` }).click()
    await friend.getByRole('dialog').click()
    await friend.getByRole('radio', { name: rating }).locator('..').click()
    await expect(friend.getByText('Saved')).toBeVisible()
    await friend.keyboard.press('Escape')
  }
  await expect(friend.getByRole('button', { name: 'Day 8, ready to open' })).toBeVisible()
  await shot(friend, '09-friend-grid', project, true)
  if (project === 'desktop') {
    await friend.setViewportSize({ width: 1680, height: 1050 })
    await shot(friend, '09b-friend-grid-wide', project, true)
    await friend.setViewportSize({ width: 1280, height: 720 })
  }

  await friend.getByRole('button', { name: 'Day 12, locked' }).click()
  await friend.waitForTimeout(150)
  await friend.screenshot({ path: `${directory}/10-friend-no-peeking-${project}.png` })

  await friend.getByRole('button', { name: 'Day 8, ready to open' }).click()
  await friend.waitForTimeout(1000)
  await friend.screenshot({ path: `${directory}/11-friend-reveal-${project}.png` })
  // Mid fade: the announcement dissolves while the card rises and the rig dims.
  await friend.waitForTimeout(1750)
  await friend.screenshot({ path: `${directory}/11b-friend-reveal-fade-${project}.png` })
  await expect(friend.getByRole('link', { name: /Open in Deezer|Search on Deezer/ })).toBeVisible({ timeout: 10_000 })
  await shot(friend, '12-friend-song-card', project)
  const faces = friend.locator('fieldset.rating')
  await faces.scrollIntoViewIfNeeded()
  for (const [index, name] of RATINGS.entries()) {
    await friend.getByRole('radio', { name }).locator('..').hover()
    await friend.waitForTimeout(160)
    await faces.screenshot({ path: `${directory}/12b-rating-hover-${index + 1}-${project}.png` })
  }
  await friend.getByRole('radio', { name: '5 out of 5: Fire' }).locator('..').click()
  await friend.mouse.move(1, 1)
  await expect(friend.getByText('Saved')).toBeVisible()
  await friend.waitForTimeout(500)
  await faces.screenshot({ path: `${directory}/12c-rating-fire-${project}.png` })
  await shot(friend, '12d-friend-song-card-rated', project)
  await friend.keyboard.press('Escape')

  await friend.getByRole('tab', { name: /My Drops/ }).click()
  await shot(friend, '13-friend-drops', project, true)
  await friend.getByRole('button', { name: 'Change platform' }).click()
  await expect(friend.getByRole('dialog')).toBeVisible()
  await shot(friend, '13b-platform-dialog', project)
  await friend.getByText('Spotify', { exact: true }).click()
  await expect(friend.getByRole('dialog')).toHaveCount(0)

  const opensUrl = `/api/c/${slug}/opens?tz=America/Montreal`
  for (const scores of CROWD) {
    const listener = await browser.newContext({ baseURL })
    const opened = await listener.request.post(opensUrl, { headers, data: { days: Object.keys(scores).map(Number) } })
    expect(opened.status()).toBe(204)
    for (const [day, score] of Object.entries(scores)) {
      const rated = await listener.request.put(`/api/c/${slug}/ratings/${day}?tz=America/Montreal`, { headers, data: { score } })
      expect(rated.status()).toBe(204)
    }
    await listener.close()
  }
  for (const days of LISTENERS) {
    const listener = await browser.newContext({ baseURL })
    expect((await listener.request.post(opensUrl, { headers, data: { days } })).status()).toBe(204)
    await listener.close()
  }
  // A finale whose name is long: the headliner keeps its height and breaks onto two lines.
  const finale = await page.request.post('/api/calendars', {
    headers,
    data: { title: 'Two nights', from_name: 'John', message: '', start_date: montrealDate(1), day_count: 2 },
  })
  const finaleId = (await finale.json()).id as number
  for (const url of ['https://www.deezer.com/track/401', 'https://www.deezer.com/track/402']) {
    expect((await page.request.post(`/api/calendars/${finaleId}/tracks`, { headers, data: { url } })).status()).toBe(201)
  }
  const finaleSlug = (await (await page.request.post(`/api/calendars/${finaleId}/publish`, { headers })).json()).calendar.slug as string
  await friend.goto(`/c/${finaleSlug}`)
  await friend.getByRole('button', { name: 'Open the calendar' }).click()
  await expect(friend.getByRole('button', { name: 'Day 2, ready to open' })).toBeVisible()
  await shot(friend, '09c-headliner-today', project)
  await friend.getByRole('button', { name: 'Day 2, ready to open' }).click()
  await friend.getByRole('dialog').click()
  await expect(friend.getByRole('link', { name: /Open in Spotify|Search on Spotify/ })).toBeVisible({ timeout: 10_000 })
  await friend.keyboard.press('Escape')
  await expect(friend.getByRole('button', { name: 'Day 2, opened' })).toBeVisible()
  await shot(friend, '09d-headliner-long', project)

  await page.goto(`/studio/${id}`)
  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByRole('region', { name: "Friends' ratings" })).toBeVisible()
  await shot(page, '17-stats', project, true)
  const opens = page.getByRole('region', { name: 'Opens' })
  await opens.screenshot({ path: `${directory}/17a-stats-opens-${project}.png` })
  await page.getByRole('region', { name: "Friends' ratings" }).screenshot({ path: `${directory}/17c-stats-ratings-${project}.png` })
  const chart = page.getByRole('group', { name: /Average rating of each day/ })
  const box = await chart.boundingBox()
  if (box) await page.mouse.move(box.x + (box.width * 5.5) / 24, box.y + box.height * 0.7)
  await page.waitForTimeout(200)
  await page.locator('figure').filter({ hasText: 'Average by day' }).screenshot({ path: `${directory}/17b-stats-chart-hover-${project}.png` })
  const opensChart = page.getByRole('group', { name: /Opens of each day/ })
  const opensBox = await opensChart.boundingBox()
  if (opensBox) await page.mouse.move(opensBox.x + (opensBox.width * 0.5) / 24, opensBox.y + opensBox.height * 0.8)
  await page.waitForTimeout(200)
  await page.locator('figure').filter({ hasText: 'Opens by day' }).screenshot({ path: `${directory}/17d-stats-opens-hover-${project}.png` })
  await page.mouse.move(1, 1)
  await page.getByRole('region', { name: 'Song by song' }).getByText('Most opened').click()
  await page.getByRole('region', { name: 'Song by song' }).screenshot({ path: `${directory}/17e-stats-songs-${project}.png` })

  await page.goto(`/studio/${id}/preview?as_of=${montrealDate(3)}`)
  await expect(page.getByRole('heading', { name: 'Les 24 jours de Michelle' })).toBeVisible()
  await shot(page, '14-studio-preview', project)
  await context.close()
})

test('console screens', async ({ page }, testInfo) => {
  test.setTimeout(120_000)
  const project = testInfo.project.name
  await page.goto('/admin/')
  await expect(page.getByLabel('Password')).toBeVisible()
  await shot(page, 'console-sign-in', project)
  await signInToConsole(page, project)
  await shot(page, 'console-dashboard', project)
  await page.getByRole('button', { name: 'Invites', exact: true }).click()

  const invites: [string, string][] = [
    ['Family', '3'],
    ['Work team', '5'],
    ['Michelle', '1'],
  ]
  for (const [index, [label, uses]] of invites.entries()) {
    if (index > 0) await page.getByRole('button', { name: 'Create another invite' }).click()
    await page.getByLabel('Who is it for?').fill(label)
    await page.getByLabel('Calendars it can create').fill(uses)
    await page.getByRole('button', { name: 'Create the invite' }).click()
    await expect(page.getByText(`Invite for ${label} created`)).toBeVisible()
  }
  await shot(page, 'console-created', project, true)

  const row = (label: string) => page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: label, exact: true }) }).first()
  await row('Work team').getByRole('button', { name: 'Show the code' }).click()
  await expect(row('Work team').getByRole('img', { name: 'QR code of the invite link' })).toBeVisible()
  await shot(page, 'console-code', project, true)

  await row('Michelle').getByRole('button', { name: 'Revoke' }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shot(page, 'console-revoke', project)
  await page.getByRole('dialog').getByRole('button', { name: 'Revoke the invite' }).click()
  await expect(row('Michelle').getByText('Revoked')).toBeVisible()
  await shot(page, 'console-list', project, true)
})
