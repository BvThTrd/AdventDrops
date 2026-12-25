import type { Page } from '@playwright/test'
import { expect, overflowOf, state, test } from './fixtures'

function montrealDate(daysAgo: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montreal' }).format(
    new Date(Date.now() - daysAgo * 86_400_000),
  )
}

async function publishedCalendar(page: Page, baseURL: string, title = 'Friends 2026', settings: Record<string, unknown> = {}): Promise<string> {
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const headers = { origin: baseURL }
  const created = await page.request.post('/api/calendars', {
    headers,
    data: { title, from_name: 'John', message: 'Merry everything!', start_date: montrealDate(2), day_count: 5, ...settings },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  for (const number of [301, 302, 303, 304]) {
    const added = await page.request.post(`/api/calendars/${id}/tracks`, {
      headers,
      data: { url: `https://www.deezer.com/track/${number}` },
    })
    expect(added.status()).toBe(201)
  }
  const published = await page.request.post(`/api/calendars/${id}/publish`, { headers })
  return (await published.json()).calendar.slug as string
}

test('a friend opens today, cannot peek, and keeps their drops', async ({ page, browser, baseURL }) => {
  const slug = await publishedCalendar(page, baseURL ?? '')

  const context = await browser.newContext({ locale: 'en-US', timezoneId: 'America/Montreal' })
  const friend = await context.newPage()
  await friend.goto(`/c/${slug}`)
  await expect(friend.getByRole('heading', { name: 'Friends 2026' })).toBeVisible()
  await expect(friend.getByText('Merry everything!')).toBeVisible()
  await expect(friend).toHaveTitle('Friends 2026 \u00b7 Advent Drops')
  await friend.getByText('Deezer', { exact: true }).click()
  await friend.getByRole('button', { name: 'Open the calendar' }).click()

  await expect(friend.getByRole('button', { name: 'Day 3, ready to open' })).toBeVisible()
  await expect(friend.getByRole('button', { name: 'Day 1, waiting for you' })).toBeVisible()
  await expect(friend).toHaveTitle('Calendar \u00b7 Friends 2026')
  await expect(friend.getByRole('button', { name: 'Day 5, no song yet' })).toBeVisible()

  // The poster never reflows: a revealed name takes its own slot and nothing else moves. Measured on
  // the page, not the viewport, since opening a day may scroll.
  const place = (name: string) =>
    friend.getByRole('button', { name }).evaluate((node) => {
      const box = node.getBoundingClientRect()
      return [box.left + window.scrollX, box.top + window.scrollY, box.width, box.height]
    })
  const slotsBefore = await Promise.all(['Day 3, ready to open', 'Day 4, locked', 'Day 5, no song yet'].map(place))

  await friend.getByRole('button', { name: 'Day 4, locked' }).click()
  await expect(friend.getByText('No peeking!')).toBeVisible()

  await friend.getByRole('button', { name: 'Day 3, ready to open' }).click()
  await friend.getByRole('dialog').click()
  await expect(friend.getByRole('heading', { name: 'E2E Song 303' })).toBeVisible()
  await expect(friend).toHaveTitle('Day 3 \u00b7 Test Artist')
  await expect(friend.getByRole('link', { name: /Open in Deezer/ })).toHaveAttribute('href', 'https://www.deezer.com/track/303')
  await friend.keyboard.press('Escape')
  await expect(friend.getByRole('button', { name: 'Day 3, opened' })).toBeVisible()
  await expect(friend.getByText('No peeking!')).toHaveCount(0)
  const slotsAfter = await Promise.all(['Day 3, opened', 'Day 4, locked', 'Day 5, no song yet'].map(place))
  expect(slotsAfter).toEqual(slotsBefore)

  await friend.getByRole('tab', { name: 'My Drops (1)' }).click()
  await expect(friend.getByText('E2E Song 303')).toBeVisible()
  await expect(friend).toHaveTitle('My Drops (1) \u00b7 Friends 2026')

  await friend.reload()
  await expect(friend.getByRole('button', { name: 'Open the calendar' })).toHaveCount(0)
  await expect(friend.getByRole('button', { name: 'Day 3, opened' })).toBeVisible()

  await friend.getByRole('button', { name: 'Report this calendar' }).click()
  await friend.getByLabel('Spam or ads').check()
  await friend.getByRole('button', { name: 'Send the report' }).click()
  await expect(friend.getByText('Thank you. The site admin will look at it.')).toBeVisible()
  await context.close()
})

test('in order, the poster climbs from day 1 at the bottom to the big drop, the last acts billed larger', async ({ page, baseURL }, testInfo) => {
  const title = `Running order ${testInfo.project.name}`
  const slug = await publishedCalendar(page, baseURL ?? '', title, { day_count: 24, layout: 'ordered' })
  await page.goto(`/c/${slug}`)
  await page.getByText('Deezer', { exact: true }).click()
  await page.getByRole('button', { name: 'Open the calendar' }).click()

  const days = page.getByRole('button', { name: /^Day \d+,/ })
  await expect(days).toHaveCount(24)
  const order = await days.evaluateAll((nodes) => nodes.map((node) => Number(/^Day (\d+),/.exec(node.getAttribute('aria-label') ?? '')?.[1])))
  expect(order).toEqual(Array.from({ length: 24 }, (_, index) => 24 - index))

  const day = (number: number) => page.getByRole('button', { name: new RegExp(`^Day ${number},`) })
  const size = (number: number) => day(number).locator('.type-poster').evaluate((node) => parseFloat(getComputedStyle(node).fontSize))
  const top = await size(23)
  const second = await size(19)
  const rest = await size(15)
  expect(top).toBeGreaterThan(second)
  expect(second).toBeGreaterThan(rest)
  expect(await Promise.all([20, 16, 1].map(size))).toEqual([top, second, rest])

  // Each tier starts its own line, and day 1 closes the poster.
  const box = async (number: number) => {
    const found = await day(number).boundingBox()
    if (!found) throw new Error(`day ${number} is not on screen`)
    return found
  }
  const headliner = await box(24)
  const lastWide = await box(20)
  const firstMid = await box(19)
  const lastMid = await box(16)
  const firstNormal = await box(15)
  const first = await box(1)
  expect(lastWide.y).toBeGreaterThan(headliner.y + headliner.height - 1)
  expect(firstMid.y).toBeGreaterThan(lastWide.y + lastWide.height - 1)
  expect(firstNormal.y).toBeGreaterThan(lastMid.y + lastMid.height - 1)
  expect(first.y).toBeGreaterThan(firstNormal.y)
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)
})

test('once every day is out, the friend gets a short recap, can copy the list and open the full list', async ({ page, browser, baseURL }) => {
  const slug = await publishedCalendar(page, baseURL ?? '', 'Wrapped 2026', { start_date: montrealDate(10), day_count: 4 })

  const context = await browser.newContext({ locale: 'en-US', timezoneId: 'America/Montreal', permissions: ['clipboard-read', 'clipboard-write'] })
  const friend = await context.newPage()
  await friend.goto(`/c/${slug}`)
  await friend.getByText('Deezer', { exact: true }).click()
  await friend.getByRole('button', { name: 'Open the calendar' }).click()

  await expect(friend.getByRole('heading', { name: "That's a wrap" })).toBeVisible()
  await expect(friend.getByText('All 4 songs from John are out.')).toBeVisible()
  await expect(friend.getByText('You opened 0 of 4.')).toBeVisible()
  // The recap stays short: the list of songs is closed until asked for, and the old download is gone.
  await expect(friend.getByRole('list', { name: 'Every song of the calendar' })).toHaveCount(0)
  await expect(friend.getByRole('button', { name: 'Download the list' })).toHaveCount(0)
  // These songs come from Deezer only, so there is no YouTube queue to offer.
  await expect(friend.getByRole('link', { name: 'Listen to it all on YouTube' })).toHaveCount(0)

  await friend.getByRole('button', { name: 'Copy the list' }).click()
  await expect(friend.getByText(/^Copied! Paste it into .* on Deezer\.$/)).toBeVisible()
  const copied = (await friend.evaluate(() => navigator.clipboard.readText())).split('\n')
  expect(copied).toHaveLength(4)
  for (const line of copied) expect(line).toMatch(/^Test Artist - E2E Song 30\d$/)

  await friend.getByRole('button', { name: 'See all 4 songs' }).click()
  // The list follows the platform the friend chose: each song opens there.
  await expect(friend.getByText('Each song opens on Deezer.')).toBeVisible()
  await expect(friend.getByRole('link', { name: /E2E Song 30\d/ })).toHaveCount(4)
  expect(await friend.getByRole('link', { name: /E2E Song 30\d/ }).first().getAttribute('href')).toContain('deezer.com')
  await expect(friend.getByRole('list', { name: 'Every song of the calendar' }).getByRole('listitem')).toHaveCount(4)
  await friend.getByRole('button', { name: 'Hide the list' }).click()
  await expect(friend.getByRole('list', { name: 'Every song of the calendar' })).toHaveCount(0)
  expect(await overflowOf(friend)).toBeLessThanOrEqual(0)
  await context.close()
})

test('an unknown calendar is simply unavailable', async ({ page }) => {
  await page.goto('/c/NoSuchCal123')
  await expect(page.getByText('This calendar is not available.')).toBeVisible()
})

test('a calendar received with an invite is under Received on every browser of that invite', async ({ page, browser, baseURL }, testInfo) => {
  const title = `Friends 2026 ${testInfo.project.name}`
  // John publishes with the shared test invite, in a browser of his own.
  const johnContext = await browser.newContext()
  const john = await johnContext.newPage()
  const slug = await publishedCalendar(john, baseURL ?? '', title)
  // Checking his own share link does not make it a calendar he received.
  await john.goto(`/c/${slug}`)
  await expect(john.getByRole('heading', { name: title })).toBeVisible()
  await john.goto('/my?tab=received')
  await expect(john.getByRole('tab', { name: 'Received (0)' })).toHaveAttribute('aria-selected', 'true')
  await johnContext.close()

  // Michelle opens the link John sent her on one browser, signed in with her own invite...
  const phoneContext = await browser.newContext()
  const phone = await phoneContext.newPage()
  await phone.goto(`/join#${state().friendInviteCode}`)
  await expect(phone.getByText("You're in!")).toBeVisible()
  await phone.goto(`/c/${slug}`)
  await expect(phone.getByRole('heading', { name: title })).toBeVisible()
  await phoneContext.close()

  // ...and finds it on another browser signed in with the same invite.
  await page.goto(`/join#${state().friendInviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  await page.goto('/my')
  await expect(page.getByRole('tab', { name: 'Created (0)' })).toHaveAttribute('aria-selected', 'true')
  await page.getByRole('tab', { name: /^Received \(\d+\)$/ }).click()
  await expect(page).toHaveURL(/\/my\?tab=received$/)
  await expect(page).toHaveTitle('Received \u00b7 My calendars')
  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: title, exact: true }) })
  await expect(row.getByText('From John')).toBeVisible()
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)

  await row.getByRole('link', { name: 'Open' }).click()
  await expect(page).toHaveURL(new RegExp(`/c/${slug}$`))
  await expect(page.getByRole('heading', { name: title })).toBeVisible()
  // Back from the calendar, the received list is still the one on screen.
  await page.goBack()
  await expect(page.getByRole('tab', { name: /^Received/ })).toHaveAttribute('aria-selected', 'true')

  // Remove takes it off the list for the invite, not only in this browser.
  await row.getByRole('button', { name: `Remove ${title} from this list` }).click()
  await expect(row).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading', { name: title, exact: true })).toHaveCount(0)
})
