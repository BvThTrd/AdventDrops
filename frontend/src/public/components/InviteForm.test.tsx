import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'
import i18n from '../../shared/i18n'
import { InviteForm } from './InviteForm'

vi.mock('../session', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../session')>()),
  proveWork: vi.fn(async () => ({ algorithm: 'SHA-256', challenge: 'c', number: 1, salt: 's', signature: 'x' })),
}))

const MICHELLE = 'NOEL-7K3Q-9TFD-M2RW-4HJP-A'
const SESSION = { active: true, can_create: true, uses_left: 1, has_invite: true }

beforeAll(async () => {
  await i18n.changeLanguage('en')
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  window.localStorage.clear()
})

describe('invite form', () => {
  it('asks before leaving the invite in use, naming both invites', async () => {
    window.localStorage.setItem('ad:invite', 'NOEL-JOHN-JOHN-JOHN-JOHN-J')
    const switches: boolean[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn<typeof fetch>(async (input, init) => {
        if (String(input) === '/api/session') return Response.json(SESSION)
        const body = JSON.parse(String(init?.body)) as { switch?: boolean }
        switches.push(body.switch ?? false)
        return body.switch
          ? Response.json(SESSION)
          : Response.json(
              { error: 'invite_switch', message: 'This browser already uses another invite.', current: 'John', invite: 'Michelle' },
              { status: 409 },
            )
      }),
    )
    render(
      <MemoryRouter>
        <InviteForm initialCode={MICHELLE} autoSubmit />
      </MemoryRouter>,
    )

    expect(await screen.findByRole('heading', { name: 'Switch invites?' })).toBeTruthy()
    expect(screen.getByText(/already uses the invite \u201cJohn\u201d.*This link is the invite \u201cMichelle\u201d/)).toBeTruthy()
    expect(screen.getByRole('link', { name: 'Keep \u201cJohn\u201d' }).getAttribute('href')).toBe('/my')
    // Nothing switched yet: this browser still remembers its own invite.
    expect(window.localStorage.getItem('ad:invite')).toBe('NOEL-JOHN-JOHN-JOHN-JOHN-J')

    fireEvent.click(screen.getByRole('button', { name: 'Switch to \u201cMichelle\u201d' }))
    expect(await screen.findByText("You're in!")).toBeTruthy()
    expect(switches).toEqual([false, true])
    expect(window.localStorage.getItem('ad:invite')).toBe(MICHELLE)
  })
})
