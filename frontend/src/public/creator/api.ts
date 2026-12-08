import { api, ApiError } from '../../shared/api'
import type {
  CalendarDetail,
  CalendarInput,
  CalendarStats,
  CalendarSummary,
  ReceivedCalendar,
  FriendCalendar,
  PlatformKey,
  Track,
} from '../../shared/types'

export type TrackChanges = Partial<Pick<Track, 'note' | 'pinned' | 'title' | 'artist'>> & {
  links?: Partial<Record<PlatformKey, string>>
}
export type DayAssignment = { track_id: number; day: number | null }
/** A pasted song, and whether the calendar already held it (pasted again, or from another platform). */
export type AddedTrack = { track: Track; already: boolean }

async function addTrack(id: number, url: string): Promise<AddedTrack> {
  try {
    return { track: await api<Track>(`/calendars/${id}/tracks`, { method: 'POST', json: { url } }), already: false }
  } catch (caught) {
    const track = caught instanceof ApiError && caught.code === 'already_added' ? caught.body.track : undefined
    if (track && typeof track === 'object') return { track: track as Track, already: true }
    throw caught
  }
}

export const creatorApi = {
  list: () => api<CalendarSummary[]>('/my/calendars'),
  create: (body: CalendarInput) => api<CalendarDetail>('/calendars', { method: 'POST', json: body }),
  get: (id: number) => api<CalendarDetail>(`/calendars/${id}`),
  update: (id: number, body: Partial<CalendarInput>) =>
    api<CalendarDetail>(`/calendars/${id}`, { method: 'PATCH', json: body }),
  remove: (id: number) => api<unknown>(`/calendars/${id}`, { method: 'DELETE' }),
  /** A draft copy with the same songs and settings; it takes one use of the invite. */
  duplicate: (id: number) => api<CalendarDetail>(`/calendars/${id}/duplicate`, { method: 'POST' }),
  /** Calendars opened from a shared link with this invite, on any of its devices. */
  received: () => api<ReceivedCalendar[]>('/my/received'),
  forgetReceived: (slug: string) => api<unknown>(`/my/received/${encodeURIComponent(slug)}`, { method: 'DELETE' }),
  addTrack,
  updateTrack: (id: number, trackId: number, body: TrackChanges) =>
    api<Track>(`/calendars/${id}/tracks/${trackId}`, { method: 'PATCH', json: body }),
  removeTrack: (id: number, trackId: number) =>
    api<unknown>(`/calendars/${id}/tracks/${trackId}`, { method: 'DELETE' }),
  order: (id: number, days: DayAssignment[]) =>
    api<CalendarDetail>(`/calendars/${id}/order`, { method: 'PUT', json: { days } }),
  shuffle: (id: number) => api<CalendarDetail>(`/calendars/${id}/shuffle`, { method: 'POST' }),
  publish: (id: number) =>
    api<{ calendar: CalendarSummary; edit_url: string | null }>(`/calendars/${id}/publish`, {
      method: 'POST',
    }),
  unpublish: (id: number) => api<CalendarSummary>(`/calendars/${id}/unpublish`, { method: 'POST' }),
  rotateEditLink: (id: number) =>
    api<{ edit_url: string }>(`/calendars/${id}/edit-link`, { method: 'POST' }),
  stats: (id: number) => api<CalendarStats>(`/calendars/${id}/stats`),
  preview: (id: number, asOf: string, timezone: string) =>
    api<FriendCalendar>(
      `/calendars/${id}/preview?as_of=${asOf}&tz=${encodeURIComponent(timezone)}`,
    ),
}

export function browserTimezone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
}

export function defaultStartDate(today = new Date()): string {
  const year = today.getMonth() === 11 && today.getDate() > 24 ? today.getFullYear() + 1 : today.getFullYear()
  return `${year}-12-01`
}

export function addDays(isoDate: string, days: number): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  const date = new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, (day ?? 1) + days))
  return date.toISOString().slice(0, 10)
}

export function formatDay(isoDate: string, language: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' }).format(
    new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, day ?? 1)),
  )
}

export function formatRange(startDate: string, dayCount: number, language: string): string {
  const toDate = (isoDate: string) => {
    const [year, month, day] = isoDate.split('-').map(Number)
    return new Date(Date.UTC(year ?? 2000, (month ?? 1) - 1, day ?? 1))
  }
  const format = new Intl.DateTimeFormat(language, { day: 'numeric', month: 'short', timeZone: 'UTC' })
  const first = toDate(startDate)
  if (dayCount <= 1) return format.format(first)
  return format.formatRange(first, toDate(addDays(startDate, dayCount - 1)))
}
