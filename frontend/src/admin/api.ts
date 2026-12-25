import { ApiError, createApi, type RequestOptions } from '../shared/api'

export type InviteStatus = 'active' | 'used_up' | 'expired' | 'revoked'
export type AdminInvite = {
  id: number
  label: string
  prefix: string
  max_uses: number
  uses_left: number
  status: InviteStatus
  expires_at: string | null
  created_at: string
  last_used_at: string | null
  calendars: number
}
export type CalendarStatus = 'draft' | 'published' | 'disabled'
export type AdminCalendar = {
  id: number
  slug: string
  title: string
  from_name: string
  invite_id: number | null
  invite_label: string | null
  status: CalendarStatus
  start_date: string
  day_count: number
  track_count: number
  open_reports: number
  share_url: string
  created_at: string
  published_at: string | null
}
export type AdminOverview = {
  calendars_published: number
  calendars_draft: number
  calendars_disabled: number
  songs: number
  opens: number
  ratings: number
  open_reports: number
  invites_active: number
  invites_low: number
}
export type AdminReport = { id: number; reason: string; details: string; created_at: string }
export type InviteCode = { code: string; link: string }
export type NewInvite = { label: string; uses: number; prefix: string; expires: string | null }

const request = createApi('/api/admin')
const signedOutListeners = new Set<() => void>()

/** Calls back whenever the server says the console session is over (expired or signed out). */
export function onSignedOut(listener: () => void): () => void {
  signedOutListeners.add(listener)
  return () => {
    signedOutListeners.delete(listener)
  }
}

async function admin<T>(path: string, options?: RequestOptions): Promise<T> {
  try {
    return await request<T>(path, options)
  } catch (caught) {
    if (caught instanceof ApiError && caught.code === 'admin_signed_out') {
      for (const listener of signedOutListeners) listener()
    }
    throw caught
  }
}

export const adminApi = {
  session: () => admin<{ active: boolean }>('/session'),
  signIn: (password: string, code: string) =>
    admin<{ active: boolean }>('/login', { method: 'POST', json: { password, code } }),
  signOut: () => admin<unknown>('/logout', { method: 'POST' }),
  invites: () => admin<AdminInvite[]>('/invites'),
  create: (body: NewInvite) =>
    admin<{ invite: AdminInvite; code: string; link: string }>('/invites', { method: 'POST', json: body }),
  revoke: (id: number) => admin<AdminInvite>(`/invites/${id}/revoke`, { method: 'POST' }),
  code: (id: number) => admin<InviteCode>(`/invites/${id}/code`),
  overview: () => admin<AdminOverview>('/overview'),
  calendars: () => admin<AdminCalendar[]>('/calendars'),
  disable: (id: number) => admin<AdminCalendar>(`/calendars/${id}/disable`, { method: 'POST' }),
  enable: (id: number) => admin<AdminCalendar>(`/calendars/${id}/enable`, { method: 'POST' }),
  reports: (id: number) => admin<AdminReport[]>(`/calendars/${id}/reports`),
  closeReport: (id: number) => admin<AdminCalendar>(`/reports/${id}/close`, { method: 'POST' }),
  closeReports: (calendarId: number) => admin<AdminCalendar>(`/calendars/${calendarId}/reports/close`, { method: 'POST' }),
}

export const qrUrl = (id: number) => `/api/admin/invites/${id}/qr.svg`
