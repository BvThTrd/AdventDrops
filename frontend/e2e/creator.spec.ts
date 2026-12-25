import { expect, overflowOf, state, test } from './fixtures'

test('a creator builds, previews and publishes a calendar', async ({ page }, testInfo) => {
  // Every test signs in with the same invite, so calendars from the other project share My calendars.
  const title = `Noel 2026 ${testInfo.project.name}`
  await page.goto(`/join#${state().inviteCode}`)
  await page.getByRole('link', { name: 'Create a calendar' }).click()

  await page.getByLabel('Title').fill(title)
  await page.getByLabel('From').fill('John')
  await page.getByLabel('Number of days').fill('5')
  await page.getByRole('button', { name: 'Create the calendar' }).click()
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  await expect(page.getByText('0/5 songs')).toBeVisible()
  await expect(page).toHaveTitle(`Studio \u00b7 ${title}`)

  await page
    .getByLabel('Add songs')
    .fill(['https://www.deezer.com/track/101', 'https://www.deezer.com/track/102', 'https://www.deezer.com/track/103'].join('\n'))
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect(page.getByText('3/5 songs')).toBeVisible()
  await expect(page.getByText('added')).toHaveCount(3)

  await page.getByRole('button', { name: /^E2E Song 101 Test Artist/ }).click()
  await page.getByLabel('Your note').fill('Our song from the road trip')
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  await page.getByRole('button', { name: /^E2E Song 103 Test Artist/ }).click()
  await page.getByLabel('Move to').selectOption('5')
  await expect(page.getByRole('dialog')).toBeHidden()
  const dayFive = page.locator('li', { hasText: 'Day 5' })
  await expect(dayFive.getByText('E2E Song 103')).toBeVisible()

  await page.getByRole('button', { name: 'Shuffle' }).click()
  await expect(page.getByText('3/5 songs')).toBeVisible()

  const preview = page.locator('section', { hasText: 'Preview' })
  await preview.getByRole('slider').fill('0')
  await expect(preview.getByText('TBA', { exact: true })).toHaveCount(3)
  await expect(preview.getByText('TBD', { exact: true })).toHaveCount(2)

  await page.getByRole('button', { name: 'Publish' }).click()
  const dialog = page.getByRole('dialog', { name: 'Share your calendar' })
  await expect(dialog.getByText('2 days have no song yet')).toBeVisible()
  await expect(dialog.getByLabel('Link for your friends')).toHaveValue(/\/c\/[A-Za-z0-9]{12}$/)
  await expect(dialog.getByLabel('Private edit link')).toHaveValue(/\/edit#[A-Za-z0-9_-]{43}$/)
  await expect(dialog.getByRole('img', { name: 'QR code of the share link' })).toBeVisible()
  await expect(dialog.getByLabel('Message to send with it')).toHaveValue(/ made you a musical advent calendar: 5 songs, one a day \(.*\)\. Open it here: https?:\/\/\S+\/c\/[A-Za-z0-9]{12}$/)
  await dialog.getByRole('button', { name: 'Close' }).click()

  await page.goto('/my')
  const card = page.locator('li', { hasText: title })
  await expect(card.getByText('Published')).toBeVisible()
  await expect(card.getByText('3/5 songs')).toBeVisible()

  // The share message stays reachable after publishing, without the one-time edit link.
  await card.getByRole('button', { name: `Share ${title}` }).click()
  const again = page.getByRole('dialog', { name: 'Share your calendar' })
  await expect(again.getByLabel('Message to send with it')).toHaveValue(/Open it here: /)
  await expect(again.getByLabel('Private edit link')).toHaveCount(0)
  await expect(again.getByRole('button', { name: /Lost your edit link/ })).toHaveCount(0)
  await again.getByRole('button', { name: 'Close' }).click()
})

test('a long pasted link never widens the page while it is looked up', async ({ page }) => {
  await page.goto(`/join#${state().inviteCode}`)
  await page.getByRole('link', { name: 'Create a calendar' }).click()
  await page.getByLabel('Title').fill('Long links')
  await page.getByLabel('From').fill('John')
  await page.getByRole('button', { name: 'Create the calendar' }).click()
  await expect(page.getByText('0/24 songs')).toBeVisible()
  await page.route('**/api/calendars/*/tracks', async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 1500))
    await route.continue()
  })

  await page
    .getByLabel('Add songs')
    .fill('https://www.deezer.com/en/track/3135556?utm_source=share&utm_medium=copy-link&utm_campaign=advent-drops-long-tracking-parameter')
  const idle = await page.getByRole('button', { name: 'Add songs' }).boundingBox()
  await page.getByRole('button', { name: 'Add songs' }).click()
  const finding = page.getByRole('button', { name: 'Finding songs...' })
  await expect(finding).toBeVisible()
  // A spinner turns in the button and beside the song being searched; the words stay the same.
  await expect(finding.locator('svg')).toBeVisible()
  await expect(page.getByRole('listitem').filter({ hasText: 'searching' }).locator('svg')).toBeVisible()
  expect((await finding.boundingBox())?.width).toBe(idle?.width)
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  await expect(page.getByText('1/24 songs')).toBeVisible()
})

test('a song shows once, however late its reply comes and however often it is pasted', async ({ page, baseURL }) => {
  await page.goto(`/join#${state().inviteCode}`)
  await page.getByRole('link', { name: 'Create a calendar' }).click()
  await page.getByLabel('Title').fill('Slow replies')
  await page.getByLabel('From').fill('John')
  await page.getByLabel('Number of days').fill('5')
  await page.getByRole('button', { name: 'Create the calendar' }).click()
  await expect(page.getByText('0/5 songs')).toBeVisible()
  const id = page.url().split('/studio/')[1]
  await page.getByLabel('Add songs').fill(['https://www.deezer.com/track/201', 'https://www.deezer.com/track/202'].join('\n'))
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect(page.getByText('2/5 songs')).toBeVisible()

  // The server stores the song at once; its reply to the studio comes late.
  let release = () => {}
  const released = new Promise<void>((resolve) => {
    release = resolve
  })
  await page.route('**/api/calendars/*/tracks', async (route) => {
    const response = await route.fetch()
    await released
    await route.fulfill({ response })
  })
  await page.getByLabel('Add songs').fill('https://www.deezer.com/track/203')
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect
    .poll(async () => (await (await page.request.get(`/api/calendars/${id}`, { headers: { origin: baseURL ?? '' } })).json()).track_count)
    .toBe(3)
  // The shuffle's reply already holds the song when its own reply lands.
  await page.getByRole('button', { name: 'Shuffle' }).click()
  const song = page.getByRole('button', { name: /^E2E Song 203 Test Artist/ })
  await expect(song).toHaveCount(1)
  release()
  await expect(page.getByText('added')).toHaveCount(1)
  await expect(song).toHaveCount(1)
  await expect(page.getByText('3/5 songs')).toBeVisible()
  await page.unroute('**/api/calendars/*/tracks')

  // Pasted again, any way the link is written: the song is already there.
  await page.getByLabel('Add songs').fill('https://www.deezer.com/en/track/203?utm_source=share')
  await page.getByRole('button', { name: 'Add songs' }).click()
  await expect(page.getByText('already in')).toBeVisible()
  await expect(song).toHaveCount(1)
  await expect(page.getByText('3/5 songs')).toBeVisible()
  await page.reload()
  await expect(page.getByText('3/5 songs')).toBeVisible()
  await expect(song).toHaveCount(1)
})

test('a creator duplicates a calendar: same songs and settings, a numbered title, a new draft', async ({ page, baseURL }, testInfo) => {
  const title = `Michelle mix ${testInfo.project.name}`
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const headers = { origin: baseURL ?? '' }
  const created = await page.request.post('/api/calendars', {
    headers,
    data: { title, from_name: 'John', message: 'For Michelle', start_date: '2024-01-01', day_count: 3 },
  })
  const { id } = await created.json()
  for (const number of [501, 502]) {
    await page.request.post(`/api/calendars/${id}/tracks`, { headers, data: { url: `https://www.deezer.com/track/${number}` } })
  }
  await page.request.post(`/api/calendars/${id}/publish`, { headers })

  await page.goto('/my')
  // Its last day is long behind it: it is wrapped, not online.
  const original = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await expect(original.getByText('Wrapped')).toBeVisible()
  const left = Number((await page.getByText(/^This invite lets you create \d+ calendar/).textContent())?.match(/\d+/)?.[0])
  await page.getByRole('button', { name: `Duplicate ${title}`, exact: true }).click()
  const dialog = page.getByRole('dialog', { name: `Duplicate \u201c${title}\u201d?` })
  await expect(dialog.getByText(`leaving ${left - 1}.`)).toBeVisible()
  await dialog.getByRole('button', { name: 'Duplicate' }).click()
  await expect(page.getByText(`\u201c${title} (1)\u201d is ready, as a draft.`)).toBeVisible()
  await expect(page.getByText(new RegExp(`^This invite lets you create ${left - 1} calendar`))).toBeVisible()

  const copy = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: `${title} (1)`, exact: true }) })
  await expect(copy.getByText('Draft')).toBeVisible()
  // Calendars still running come before the one that has wrapped.
  const titles = await page.getByRole('heading', { level: 2 }).allTextContents()
  expect(titles.indexOf(`${title} (1)`)).toBeGreaterThanOrEqual(0)
  expect(titles.indexOf(`${title} (1)`)).toBeLessThan(titles.indexOf(title))
  await expect(copy.getByText('2/3 songs')).toBeVisible()
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)

  await copy.getByRole('link', { name: 'Edit' }).click()
  await expect(page.getByRole('heading', { name: `${title} (1)` })).toBeVisible()
  await expect(page.getByRole('button', { name: /^E2E Song 501 Test Artist/ })).toBeVisible()
  await expect(page.getByRole('button', { name: /^E2E Song 502 Test Artist/ })).toBeVisible()
})

test('a creator renames a calendar from its settings in the studio', async ({ page, baseURL }, testInfo) => {
  const title = `Rename me ${testInfo.project.name}`
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const created = await page.request.post('/api/calendars', {
    headers: { origin: baseURL ?? '' },
    data: { title, from_name: 'John', start_date: '2026-12-01', day_count: 5 },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()

  await page.goto(`/studio/${id}`)
  await page.getByRole('button', { name: 'Calendar settings' }).click()
  await page.getByLabel('Title').fill(`${title} for Michelle`)
  await page.getByRole('button', { name: 'Save' }).click()
  await expect(page.getByRole('heading', { level: 1, name: `${title} for Michelle` })).toBeVisible()
  await expect(page.getByLabel('Title')).toBeHidden()
  await expect(page.getByRole('alert')).toHaveCount(0)

  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: `${title} for Michelle` })).toBeVisible()
})
