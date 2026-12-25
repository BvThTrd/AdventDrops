import { signInToConsole } from './console'
import { expect, overflowOf, state, test } from './fixtures'

test('the admin signs in at /admin with a password and a code, creates and revokes an invite, and disables a calendar', async ({ page, baseURL }, testInfo) => {
  test.setTimeout(90_000)
  const label = `Michelle ${testInfo.project.name}`
  await page.goto('/admin')
  await expect(page).toHaveURL(/\/admin\/$/)
  await expect(page.getByRole('heading', { name: 'Console' })).toBeVisible()
  // A styled page, not bare HTML: the primary button is the poster's white pill.
  await expect(page.getByRole('button', { name: 'Sign in' })).toHaveCSS('background-color', 'rgb(255, 255, 255)')

  if (testInfo.project.name === 'desktop') {
    await page.getByLabel('Password').fill('not the password')
    await page.getByLabel('Authenticator code').fill('000000')
    await page.getByRole('button', { name: 'Sign in' }).click()
    await expect(page.getByText('Wrong password or code.')).toBeVisible()
  }
  await signInToConsole(page, testInfo.project.name)

  // The console opens on its Dashboard tab: the site's numbers, then Invites is one tab away.
  await expect(page.getByRole('heading', { name: 'Dashboard' })).toBeVisible()
  await expect(page.getByText('Calendars online')).toBeVisible()
  await expect(page.getByText('Open reports')).toBeVisible()
  await expect(page.getByText('Invites nearly used up')).toBeVisible()
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  await page.getByRole('button', { name: 'Invites', exact: true }).click()

  // The new invite form has one field per row: the inputs start at the same edge, share a width
  // and follow each other down.
  const fields = await Promise.all(
    ['Who is it for?', 'Calendars it can create', 'Prefix', 'Last valid day (optional)'].map((name) => page.getByLabel(name).boundingBox()),
  )
  expect(new Set(fields.map((box) => Math.round(box?.x ?? -1))).size, JSON.stringify(fields)).toBe(1)
  expect(new Set(fields.map((box) => Math.round(box?.width ?? -1))).size, JSON.stringify(fields)).toBe(1)
  expect(fields.every((box, index) => index === 0 || (box?.y ?? 0) > (fields[index - 1]?.y ?? 0))).toBe(true)

  await page.getByLabel('Who is it for?').fill(label)
  await page.getByLabel('Calendars it can create').fill('2')
  await page.getByRole('button', { name: 'Create the invite' }).click()
  await expect(page.getByText(`Invite for ${label} created`)).toBeVisible()
  await expect(page.getByRole('img', { name: 'QR code of the invite link' })).toBeVisible()
  await expect(page.getByLabel('Invite link')).toHaveValue(/\/join#NOEL-/)
  // Nothing in the console may push the page sideways, on a phone least of all.
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)

  // The admin tries the new link in a browser signed in with their own invite: it asks first.
  const link = await page.getByLabel('Invite link').inputValue()
  const own = await page.context().newPage()
  await own.goto(`/join#${state().inviteCode}`)
  await expect(own.getByText("You're in!")).toBeVisible()
  await own.goto('/my')
  await own.goto(link)
  await expect(own.getByRole('heading', { name: 'Switch invites?' })).toBeVisible()
  await expect(own.getByText(`already uses the invite \u201cBrowser tests\u201d. This link is the invite \u201c${label}\u201d`)).toBeVisible()
  await own.getByRole('link', { name: 'Keep \u201cBrowser tests\u201d' }).click()
  await expect(own).toHaveURL(/\/my$/)
  // The same browser makes and publishes a calendar for the moderation steps below.
  const calendarTitle = `Moderated ${testInfo.project.name}`
  const headers = { origin: baseURL ?? '' }
  const made = await own.request.post('/api/calendars', {
    headers,
    data: { title: calendarTitle, from_name: 'John', start_date: '2024-01-01', day_count: 3 }, // long past, so the console shows it as wrapped
  })
  expect(made.status()).toBe(201)
  const { id } = await made.json()
  const published = await own.request.post(`/api/calendars/${id}/publish`, { headers })
  const slug = (await published.json()).calendar.slug as string
  // A friend reports it (the public endpoint allows 5 an hour per address, so just this one).
  const reported = await own.request.post(`/api/c/${slug}/report`, { headers, data: { reason: 'spam', details: 'Ads in the notes' } })
  expect(reported.status()).toBe(204)
  await own.close()

  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: label }) })
  await expect(row.getByText('Active')).toBeVisible()
  await row.getByRole('button', { name: 'Show the code' }).click()
  await expect(row.getByText(/^NOEL-[0-9A-Z-]+$/)).toBeVisible()
  await expect(row.getByRole('img', { name: 'QR code of the invite link' })).toBeVisible()
  await row.getByRole('button', { name: 'Revoke' }).click()
  await page.getByRole('dialog', { name: `Revoke ${label}?` }).getByRole('button', { name: 'Revoke the invite' }).click()
  await expect(row.getByText('Revoked')).toBeVisible()
  await expect(row.getByText(/^NOEL-/)).toBeHidden()

  // Moderation, in the console session already open: disabling hides the calendar from friends,
  // enabling gives it back as it was. No second sign-in: each authenticator code works once.
  expect((await page.request.get(`/api/c/${slug}`)).status()).toBe(200)
  await page.getByRole('button', { name: 'Calendars', exact: true }).click()
  const calendarRow = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: calendarTitle }) })
  await expect(calendarRow.getByText('Wrapped')).toBeVisible()
  await expect(calendarRow.getByText('1 open report')).toBeVisible()
  await calendarRow.getByRole('button', { name: 'Read the reports' }).click()
  await expect(calendarRow.getByText('Ads in the notes')).toBeVisible()
  await calendarRow.getByRole('button', { name: 'Mark as handled' }).click()
  await expect(calendarRow.getByText('1 open report')).toBeHidden()
  await calendarRow.getByRole('button', { name: 'Disable' }).click()
  await page.getByRole('dialog', { name: `Disable ${calendarTitle}?` }).getByRole('button', { name: 'Disable the calendar' }).click()
  await expect(calendarRow.getByText('Disabled')).toBeVisible()
  expect((await page.request.get(`/api/c/${slug}`)).status()).toBe(404)
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  await calendarRow.getByRole('button', { name: 'Enable again' }).click()
  await expect(calendarRow.getByText('Wrapped')).toBeVisible()
  expect((await page.request.get(`/api/c/${slug}`)).status()).toBe(200)
  await page.getByRole('button', { name: 'Invites', exact: true }).click()

  // On the smallest phone, in either language, the header keeps Sign out on the screen.
  const screen = page.viewportSize()
  await page.setViewportSize({ width: 320, height: 640 })
  for (const [language, signOut] of [
    ['fr', 'Se d\u00e9connecter'],
    ['en', 'Sign out'],
  ]) {
    await page.getByRole('button', { name: language, exact: true }).click()
    const box = await page.getByRole('button', { name: signOut }).boundingBox()
    expect(box && box.x >= 0 && box.x + box.width <= 320, `${signOut} at ${JSON.stringify(box)}`).toBe(true)
    expect(await overflowOf(page)).toBeLessThanOrEqual(0)
  }
  // On a phone the language stays beside the logo, and Sign out has the row below to itself.
  await page.setViewportSize({ width: 360, height: 640 })
  const logo = await page.locator('header svg').first().boundingBox()
  const languages = await page.getByRole('group', { name: 'Language' }).boundingBox()
  const leave = await page.getByRole('button', { name: 'Sign out' }).boundingBox()
  if (!logo || !languages || !leave) throw new Error('the header lost its logo, language or Sign out')
  expect(Math.abs(languages.y + languages.height / 2 - (logo.y + logo.height / 2))).toBeLessThan(8)
  expect(leave.y).toBeGreaterThanOrEqual(languages.y + languages.height)
  if (screen) await page.setViewportSize(screen)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
})
