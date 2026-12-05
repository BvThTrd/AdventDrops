import type { FriendCalendar, PlatformKey } from '../../shared/types'
import { PLATFORMS } from '../../shared/platforms'

const PLATFORM_KEY = 'ad:platform'
const RECEIVED_KEY = 'ad:received'
// Enough for every calendar a person could follow in a season; the oldest drop off first.
const RECEIVED_LIMIT = 50

/** A calendar someone shared with this browser, kept so My calendars can list it. */
export type ReceivedCalendar = Pick<FriendCalendar, 'slug' | 'title' | 'from_name' | 'start_date' | 'day_count'>

function read<T>(key: string, fallback: T): T {
  try {
    const raw = window.localStorage.getItem(key)
    return raw === null ? fallback : (JSON.parse(raw) as T)
  } catch {
    return fallback
  }
}

function write(key: string, value: unknown): void {
  try {
    window.localStorage.setItem(key, JSON.stringify(value))
  } catch {
    // Private browsing can refuse storage; progress then lives only in this tab.
  }
}

function readDays(key: string): Set<number> {
  const days = read<unknown>(key, [])
  return new Set(Array.isArray(days) ? days.filter((day): day is number => Number.isInteger(day)) : [])
}

export function loadOpened(slug: string): Set<number> {
  return readDays(`ad:opened:${slug}`)
}

export function saveOpened(slug: string, opened: Set<number>): void {
  write(`ad:opened:${slug}`, [...opened])
}

/** Opened days the server already counted, so each browser counts once per day. */
export function loadCounted(slug: string): Set<number> {
  return readDays(`ad:counted:${slug}`)
}

export function saveCounted(slug: string, counted: Set<number>): void {
  write(`ad:counted:${slug}`, [...counted])
}

export function loadIntroSeen(slug: string): boolean {
  return read<boolean>(`ad:intro:${slug}`, false) === true
}

export function saveIntroSeen(slug: string): void {
  write(`ad:intro:${slug}`, true)
}

export function loadPlatform(): PlatformKey | null {
  const value = read<unknown>(PLATFORM_KEY, null)
  return PLATFORMS.some((platform) => platform.key === value) ? (value as PlatformKey) : null
}

export function savePlatform(platform: PlatformKey): void {
  write(PLATFORM_KEY, platform)
}

function isReceived(value: unknown): value is ReceivedCalendar {
  if (typeof value !== 'object' || value === null) return false
  const entry = value as Record<string, unknown>
  return (
    typeof entry.slug === 'string' &&
    entry.slug !== '' &&
    typeof entry.title === 'string' &&
    typeof entry.from_name === 'string' &&
    typeof entry.start_date === 'string' &&
    Number.isInteger(entry.day_count)
  )
}

/** Calendars opened from a shared link in this browser, the last one opened first. */
export function loadReceived(): ReceivedCalendar[] {
  const entries = read<unknown>(RECEIVED_KEY, [])
  return Array.isArray(entries) ? entries.filter(isReceived) : []
}

/** Puts the calendar first, with its current title and dates; opening it again moves it back up. */
export function rememberReceived(calendar: ReceivedCalendar): void {
  const { slug, title, from_name, start_date, day_count } = calendar
  const others = loadReceived().filter((entry) => entry.slug !== slug)
  write(RECEIVED_KEY, [{ slug, title, from_name, start_date, day_count }, ...others].slice(0, RECEIVED_LIMIT))
}

/** Drops the calendar from the list only: its opened days and ratings stay, and its link brings it back. */
export function forgetReceived(slug: string): void {
  const entries = loadReceived()
  if (entries.some((entry) => entry.slug === slug)) write(RECEIVED_KEY, entries.filter((entry) => entry.slug !== slug))
}
