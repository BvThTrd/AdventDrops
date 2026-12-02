import { expect, state, test } from './fixtures'

function montrealDate(daysAgo: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montreal' }).format(
    new Date(Date.now() - daysAgo * 86_400_000),
  )
}

test('a friend rates a song, keeps the score, and the creator sees it', async ({ page, browser, baseURL }) => {
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const headers = { origin: baseURL ?? '' }
  const created = await page.request.post('/api/calendars', {
    headers,
    data: { title: 'Rated 2026', from_name: 'Kiki', start_date: montrealDate(2), day_count: 5 },
  })
  expect(created.status()).toBe(201)
  const { id } = await created.json()
  for (const number of [501, 502, 503]) {
    const added = await page.request.post(`/api/calendars/${id}/tracks`, {
      headers,
      data: { url: `https://www.deezer.com/track/${number}` },
    })
    expect(added.status()).toBe(201)
  }
  const published = await page.request.post(`/api/calendars/${id}/publish`, { headers })
  const slug = (await published.json()).calendar.slug as string

  await page.goto(`/studio/${id}`)
  await expect(page.getByText('No ratings yet.', { exact: false })).toBeVisible()

  const context = await browser.newContext({ locale: 'en-US', timezoneId: 'America/Montreal' })
  const friend = await context.newPage()
  await friend.goto(`/c/${slug}`)
  await friend.getByText('Deezer', { exact: true }).click()
  await friend.getByRole('button', { name: 'Open the calendar' }).click()
  await friend.getByRole('button', { name: 'Day 3, ready to open' }).click()
  await friend.getByRole('dialog').click()
  await expect(friend.getByRole('heading', { name: 'E2E Song 503' })).toBeVisible()
  await expect(friend.getByText('Rate this song')).toBeVisible()

  await friend.getByRole('radio', { name: '4 out of 5: Love it' }).locator('..').click()
  await friend.getByRole('radio', { name: '5 out of 5: Fire' }).locator('..').click()
  await expect(friend.getByText('Saved')).toBeVisible()
  await expect(friend.getByRole('radio', { name: '5 out of 5: Fire' })).toBeChecked()

  await friend.reload()
  await friend.getByRole('button', { name: 'Day 3, opened' }).click()
  await expect(friend.getByRole('radio', { name: '5 out of 5: Fire' })).toBeChecked()
  await friend.keyboard.press('Escape')
  await friend.getByRole('tab', { name: 'My Drops (1)' }).click()
  await expect(friend.getByText('Your rating: Fire')).toBeAttached()
  await context.close()

  await page.reload()
  const panel = page.getByRole('heading', { name: /Friends' ratings/ })
  await expect(panel).toContainText('5.0 out of 5, 1 rating')
  await expect(page.getByText('1 rating from 1 friend')).toBeVisible()
  const songs = page.getByRole('table', { name: 'Average rating and number of ratings for each song' })
  await expect(songs.getByRole('row').filter({ hasText: 'E2E Song 503' })).toContainText('5.0')
  await songs.locator('..').getByText('Top rated').click()
  await expect(songs.locator('tbody tr').first()).toContainText('E2E Song 503')
})
