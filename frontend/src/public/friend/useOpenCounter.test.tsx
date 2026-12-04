import { cleanup, render, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { loadCounted, saveCounted } from './storage'
import { uncounted, useOpenCounter } from './useOpenCounter'

const SLUG = 'AbCdEfGh1234'

function Counter({ slug, opened }: { slug?: string; opened: Set<number> }) {
  useOpenCounter(slug, opened)
  return null
}

function serverAnswers(status: number) {
  const fetchMock = vi.fn<typeof fetch>(async () =>
    status === 204 ? new Response(null, { status }) : Response.json({ error: 'rate_limited' }, { status }),
  )
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function sentDays(fetchMock: ReturnType<typeof serverAnswers>, call: number): unknown {
  return JSON.parse(String(fetchMock.mock.calls[call]?.[1]?.body))
}

beforeEach(() => window.localStorage.clear())
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('open counter', () => {
  it('picks the opened days the server has not counted yet, in order', () => {
    expect(uncounted(new Set([3, 1, 2, 40, 0]), new Set([2]))).toEqual([1, 3])
  })

  it('reports each day once per browser, days opened before included', async () => {
    saveCounted(SLUG, new Set([1]))
    const fetchMock = serverAnswers(204)
    const { rerender } = render(<Counter slug={SLUG} opened={new Set([1, 2, 3])} />)
    await waitFor(() => expect(loadCounted(SLUG)).toEqual(new Set([1, 2, 3])))
    expect(fetchMock).toHaveBeenCalledTimes(1)
    expect(String(fetchMock.mock.calls[0]?.[0])).toMatch(/^\/api\/c\/AbCdEfGh1234\/opens\?tz=/)
    expect(fetchMock.mock.calls[0]?.[1]?.method).toBe('POST')
    expect(sentDays(fetchMock, 0)).toEqual({ days: [2, 3] })

    rerender(<Counter slug={SLUG} opened={new Set([1, 2, 3, 4])} />)
    await waitFor(() => expect(loadCounted(SLUG).has(4)).toBe(true))
    expect(fetchMock).toHaveBeenCalledTimes(2)
    expect(sentDays(fetchMock, 1)).toEqual({ days: [4] })
  })

  it('sends a day again later when the server could not count it', async () => {
    const refused = serverAnswers(429)
    const { rerender } = render(<Counter slug={SLUG} opened={new Set([5])} />)
    await waitFor(() => expect(refused).toHaveBeenCalledTimes(1))
    await new Promise((resolve) => window.setTimeout(resolve, 0))
    expect(loadCounted(SLUG)).toEqual(new Set())

    const accepted = serverAnswers(204)
    rerender(<Counter slug={SLUG} opened={new Set([5])} />)
    await waitFor(() => expect(loadCounted(SLUG)).toEqual(new Set([5])))
    expect(sentDays(accepted, 0)).toEqual({ days: [5] })
  })

  it('sends nothing from a preview', () => {
    const fetchMock = serverAnswers(204)
    render(<Counter opened={new Set([1])} />)
    expect(fetchMock).not.toHaveBeenCalled()
  })
})
