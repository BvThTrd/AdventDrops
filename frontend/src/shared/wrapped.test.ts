import { describe, expect, it } from 'vitest'
import { isWrapped, lastDay, localToday } from './wrapped'

const advent = { status: 'published', start_date: '2026-12-01', day_count: 24 }

describe('lastDay', () => {
  it('counts the first day as day one', () => {
    expect(lastDay('2026-12-01', 24)).toBe('2026-12-24')
    expect(lastDay('2026-12-01', 1)).toBe('2026-12-01')
  })
  it('crosses month and year ends', () => {
    expect(lastDay('2026-12-20', 31)).toBe('2027-01-19')
  })
})

describe('localToday', () => {
  it('uses the reader\'s own calendar date', () => {
    expect(localToday(new Date(2026, 11, 5, 23, 59))).toBe('2026-12-05')
    expect(localToday(new Date(2027, 0, 1, 0, 0))).toBe('2027-01-01')
  })
})

describe('isWrapped', () => {
  it('stays running through the last day itself', () => {
    expect(isWrapped(advent, new Date(2026, 11, 24, 23, 59))).toBe(false)
  })
  it('is wrapped from the day after the last one', () => {
    expect(isWrapped(advent, new Date(2026, 11, 25, 0, 0))).toBe(true)
  })
  it('is not wrapped before it starts', () => {
    expect(isWrapped(advent, new Date(2026, 10, 30))).toBe(false)
  })
  it('only ever applies to a published calendar', () => {
    expect(isWrapped({ ...advent, status: 'draft' }, new Date(2027, 5, 1))).toBe(false)
    expect(isWrapped({ ...advent, status: 'disabled' }, new Date(2027, 5, 1))).toBe(false)
  })
})
