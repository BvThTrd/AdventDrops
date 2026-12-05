import type { Page } from '@playwright/test'
import { expect, state, test } from './fixtures'

function montrealDate(daysAgo: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montreal' }).format(
    new Date(Date.now() - daysAgo * 86_400_000),
  )
}

async function publishedCalendar(page: Page, baseURL: string): Promise<string> {
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const headers = { origin: baseURL }
  const created = await page.request.post('/api/calendars', {
    headers,
    data: { title: 'Friends 2026', from_name: 'John', message: 'Merry everything!', start_date: montrealDate(2), day_count: 5 },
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

test('an unknown calendar is simply unavailable', async ({ page }) => {
  await page.goto('/c/NoSuchCal123')
  await expect(page.getByText('This calendar is not available.')).toBeVisible()
})
