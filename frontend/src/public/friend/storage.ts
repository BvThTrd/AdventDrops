import type { PlatformKey } from '../../shared/types'
import { PLATFORMS } from '../../shared/platforms'

const PLATFORM_KEY = 'ad:platform'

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
