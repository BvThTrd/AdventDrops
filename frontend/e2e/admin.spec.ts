import { signInToConsole } from './console'
import { expect, overflowOf, test } from './fixtures'

test('the admin signs in at /admin with a password and a code, then creates and revokes an invite', async ({ page }, testInfo) => {
  test.setTimeout(90_000)
  const label = `Alix ${testInfo.project.name}`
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

  await page.getByLabel('Who is it for?').fill(label)
  await page.getByLabel('Calendars it can create').fill('2')
  await page.getByRole('button', { name: 'Create the invite' }).click()
  await expect(page.getByText(`Invite for ${label} created`)).toBeVisible()
  await expect(page.getByRole('img', { name: 'QR code of the invite link' })).toBeVisible()
  await expect(page.getByLabel('Invite link')).toHaveValue(/\/join#NOEL-/)
  // Nothing in the console may push the page sideways, on a phone least of all.
  expect(await overflowOf(page)).toBeLessThanOrEqual(0)

  const row = page.getByRole('listitem').filter({ has: page.getByRole('heading', { name: label }) })
  await expect(row.getByText('Active')).toBeVisible()
  await row.getByRole('button', { name: 'Show the code' }).click()
  await expect(row.getByText(/^NOEL-[0-9A-Z-]+$/)).toBeVisible()
  await expect(row.getByRole('img', { name: 'QR code of the invite link' })).toBeVisible()
  await row.getByRole('button', { name: 'Revoke' }).click()
  await page.getByRole('dialog', { name: `Revoke ${label}?` }).getByRole('button', { name: 'Revoke the invite' }).click()
  await expect(row.getByText('Revoked')).toBeVisible()
  await expect(row.getByText(/^NOEL-/)).toBeHidden()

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
  if (screen) await page.setViewportSize(screen)

  await page.getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
})
