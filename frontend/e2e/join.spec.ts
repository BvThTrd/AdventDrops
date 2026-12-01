import { ALPHABET, checkChar } from '../src/shared/inviteCode'
import { expect, state, test } from './fixtures'

function randomValidCode(): string {
  const body = Array.from({ length: 16 }, () => ALPHABET[Math.floor(Math.random() * 32)]).join('')
  return `NOEL-${body.match(/.{4}/g)?.join('-')}-${checkChar(body)}`
}

test('an invite link opens a session and leaves no code in the address bar', async ({ page }) => {
  const { inviteLink, baseUrl } = state()
  await page.goto(inviteLink.replace(baseUrl, ''))
  await expect(page.getByText("You're in!")).toBeVisible()
  await expect(page.getByText('This invite lets you create 2 calendars.')).toBeVisible()
  expect(new URL(page.url()).hash).toBe('')
  const cookie = (await page.context().cookies()).find((item) => item.name === '__Host-ad_session')
  expect(cookie).toMatchObject({ httpOnly: true, secure: true, sameSite: 'Lax', path: '/' })
})

test('a typo is caught before anything reaches the server', async ({ page }) => {
  const joinCalls: string[] = []
  page.on('request', (request) => {
    if (request.url().includes('/api/join')) joinCalls.push(request.url())
  })
  await page.goto('/')
  const code = state().inviteCode
  const typo = code.slice(0, -1) + (code.endsWith('A') ? 'B' : 'A')
  await page.getByLabel('Invite code').fill(typo)
  await expect(page.getByText('That code looks mistyped. Check each character.')).toBeVisible()
  await expect(page.getByRole('button', { name: "Let's go" })).toBeDisabled()
  expect(joinCalls).toEqual([])
})

test('a typed code works from the home page', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Invite code').fill(state().inviteCode.toLowerCase())
  await page.getByRole('button', { name: "Let's go" }).click()
  await expect(page.getByText("You're in!")).toBeVisible()
})

test('an unknown code gets the generic answer', async ({ page }) => {
  await page.goto('/')
  await page.getByLabel('Invite code').fill(randomValidCode())
  await page.getByRole('button', { name: "Let's go" }).click()
  await expect(page.getByText('This code does not work.')).toBeVisible()
})

test('French visitors get French pages', async ({ browser }) => {
  const context = await browser.newContext({ locale: 'fr-CA' })
  const page = await context.newPage()
  await page.goto('/')
  await expect(page.getByText('Tu as une invitation ?')).toBeVisible()
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr')
  await context.close()
})
