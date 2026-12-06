import { expect, state, test } from './fixtures'

function montrealDate(daysAgo: number): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Montreal' }).format(
    new Date(Date.now() - daysAgo * 86_400_000),
  )
}

test('a friend rates a song, keeps the score, and the creator sees it', async ({ page, browser, baseURL }, testInfo) => {
  await page.goto(`/join#${state().inviteCode}`)
  await expect(page.getByText("You're in!")).toBeVisible()
  const headers = { origin: baseURL ?? '' }
  const created = await page.request.post('/api/calendars', {
    headers,
    data: { title: 'Rated 2026', from_name: 'John', start_date: montrealDate(2), day_count: 5 },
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
  await page.getByRole('link', { name: 'Stats' }).click()
  await expect(page).toHaveURL(new RegExp(`/studio/${id}/stats$`))
  await expect(page).toHaveTitle('Stats \u00b7 Rated 2026')
  await expect(page.getByText('No opens yet.', { exact: false })).toBeVisible()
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

  await page.goto('/my')
  await page.getByRole('listitem').filter({ hasText: 'Rated 2026' }).first().getByRole('link', { name: 'Stats' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Rated 2026' })).toBeVisible()
  // Opened twice in the same browser, counted once.
  await expect(page.getByRole('region', { name: 'Opens' })).toContainText('1 open')
  await expect(page.getByText('Across 1 day.')).toBeVisible()
  await expect(page.getByRole('region', { name: "Friends' ratings" })).toContainText('1 rating from 1 friend')
  const songs = page.getByRole('table', { name: 'Opens, average rating and number of ratings for each song' })
  const rated = songs.getByRole('row').filter({ hasText: 'E2E Song 503' })
  await expect(rated).toContainText('5.0')
  await expect(rated.getByRole('cell').nth(2)).toHaveText('1')
  await songs.locator('..').getByText('Top rated').click()
  await expect(songs.locator('tbody tr').first()).toContainText('E2E Song 503')
  await songs.locator('..').getByText('By day').click()
  await expect(songs.locator('tbody tr').first()).toContainText('E2E Song 501')
  await songs.locator('..').getByText('Most opened').click()
  await expect(songs.locator('tbody tr').first()).toContainText('E2E Song 503')

  // Another friend rates day 1. Refreshing the stats page keeps it, with the new rating.
  const other = await browser.newContext({ baseURL })
  const rated1 = await other.request.put(`/api/c/${slug}/ratings/1?tz=America/Montreal`, { headers, data: { score: 2 } })
  expect(rated1.status()).toBe(204)
  await other.close()
  await page.reload()
  await expect(page.getByRole('heading', { level: 1, name: 'Rated 2026' })).toBeVisible()
  await expect(page.getByRole('region', { name: "Friends' ratings" })).toContainText('2 ratings from 2 friends')

  // Pointing at a day reads that day out; on a phone the tapped day stays read out once the finger lifts.
  const chart = page.getByRole('group', { name: /Average rating of each day/ })
  const readout = page.locator('figure').filter({ has: chart }).locator('figcaption')
  await chart.scrollIntoViewIfNeeded()
  const box = await chart.boundingBox()
  if (!box) throw new Error('the ratings chart is not on screen')
  const dayThree = { x: box.x + box.width * 0.5, y: box.y + box.height * 0.5 }
  if (testInfo.project.use.hasTouch) await page.touchscreen.tap(dayThree.x, dayThree.y)
  else await page.mouse.move(dayThree.x, dayThree.y)
  await expect(readout).toContainText('Day 3')
  await expect(readout).toContainText('5.0')
})
