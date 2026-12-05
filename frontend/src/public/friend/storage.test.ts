import { beforeEach, describe, expect, it } from 'vitest'
import { forgetReceived, loadReceived, rememberReceived, saveOpened, loadOpened, type ReceivedCalendar } from './storage'

const JOHN: ReceivedCalendar = { slug: 'JohnSlug0001', title: 'Christmas songs', from_name: 'John', start_date: '2026-12-01', day_count: 24 }
const MICHELLE: ReceivedCalendar = { slug: 'Michelle0002', title: 'Winter mix', from_name: 'Michelle', start_date: '2026-12-01', day_count: 12 }

beforeEach(() => window.localStorage.clear())

describe('received calendars', () => {
  it('lists the last calendar opened first and keeps one entry per calendar', () => {
    rememberReceived(JOHN)
    rememberReceived(MICHELLE)
    expect(loadReceived().map((calendar) => calendar.slug)).toEqual([MICHELLE.slug, JOHN.slug])

    rememberReceived({ ...JOHN, title: 'Christmas songs 2026' })
    expect(loadReceived()).toEqual([{ ...JOHN, title: 'Christmas songs 2026' }, MICHELLE])
  })

  it('keeps only what the list shows, not the songs the calendar came with', () => {
    rememberReceived({ ...JOHN, message: 'Merry everything!', tiles: [] } as ReceivedCalendar)
    expect(Object.keys(loadReceived()[0] ?? {}).sort()).toEqual(['day_count', 'from_name', 'slug', 'start_date', 'title'])
  })

  it('keeps the 50 calendars opened last', () => {
    for (let index = 0; index < 55; index += 1) rememberReceived({ ...JOHN, slug: `slug${index}` })
    const slugs = loadReceived().map((calendar) => calendar.slug)
    expect(slugs).toHaveLength(50)
    expect(slugs[0]).toBe('slug54')
    expect(slugs).not.toContain('slug4')
  })

  it('forgets a calendar from the list but not the days opened in it', () => {
    rememberReceived(JOHN)
    rememberReceived(MICHELLE)
    saveOpened(JOHN.slug, new Set([1, 2]))
    forgetReceived(JOHN.slug)
    expect(loadReceived()).toEqual([MICHELLE])
    expect([...loadOpened(JOHN.slug)]).toEqual([1, 2])
  })

  it('skips entries it cannot read instead of failing', () => {
    window.localStorage.setItem('ad:received', JSON.stringify([JOHN, { slug: 3 }, null, 'text', { ...MICHELLE, day_count: '12' }]))
    expect(loadReceived()).toEqual([JOHN])
    window.localStorage.setItem('ad:received', '{not json')
    expect(loadReceived()).toEqual([])
  })
})
