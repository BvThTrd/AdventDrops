import { expect, state, test } from './fixtures'

test('an invite follows its owner to another device and signs back in by itself', async ({ browser }, testInfo) => {
  const title = `Unfinished draft ${testInfo.project.name}`
  const laptop = await browser.newContext({ locale: 'en-US', timezoneId: 'America/Montreal' })
  const desk = await laptop.newPage()
  await desk.goto(`/join#${state().inviteCode}`)
  await expect(desk.getByText("You're in!")).toBeVisible()
  await desk.getByRole('link', { name: 'Create a calendar' }).click()
  await desk.getByLabel('Title').fill(title)
  await desk.getByLabel('From').fill('Kiki')
  await desk.getByRole('button', { name: 'Create the calendar' }).click()
  await expect(desk.getByText('Saved as you go.', { exact: false })).toBeVisible()

  const pocket = await browser.newContext({ locale: 'en-US', timezoneId: 'America/Montreal' })
  const phone = await pocket.newPage()
  await phone.goto(`/join#${state().inviteCode}`)
  await expect(phone.getByText("You're in!")).toBeVisible()
  await phone.getByRole('link', { name: 'My calendars' }).click()
  await expect(phone.getByText(title)).toBeVisible()
  await pocket.close()

  await laptop.clearCookies()
  await desk.goto('/my')
  await expect(desk.getByText(title)).toBeVisible({ timeout: 30_000 })

  await desk.getByRole('button', { name: 'Open on another device' }).click()
  await expect(desk.getByRole('img', { name: 'QR code of your invite link' })).toBeVisible()
  await expect(desk.getByLabel('Your invite link')).toHaveValue(/\/join#/)

  await desk.getByRole('button', { name: 'Forget this browser' }).click()
  const confirm = desk.getByRole('dialog', { name: 'Forget this browser?' })
  await confirm.getByRole('button', { name: 'Cancel' }).click()
  await expect(confirm).toBeHidden()
  await desk.getByRole('button', { name: 'Forget this browser' }).click()
  await confirm.getByRole('button', { name: 'Forget this browser' }).click()
  await expect(desk).toHaveURL(/\/$/)
  await desk.goto('/my')
  await expect(desk.getByText('This browser is not linked to an invite yet.', { exact: false })).toBeVisible()
  await laptop.close()
})
