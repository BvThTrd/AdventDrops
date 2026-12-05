export type Badge = 'exact' | 'matched' | 'search'
export type PlatformKey =
  | 'spotify'
  | 'apple_music'
  | 'youtube_music'
  | 'youtube'
  | 'deezer'
  | 'soundcloud'
  | 'tidal'
  | 'amazon_music'

export type TrackLink = { url: string; badge: Badge; method: string }

export type Track = {
  id: number
  day: number | null
  pinned: boolean
  source_url: string
  source_platform: PlatformKey
  title: string
  artist: string
  artwork_url: string | null
  duration_ms: number | null
  note: string
  links: Partial<Record<PlatformKey, TrackLink>>
}

export type Layout = 'scrambled' | 'ordered'
export type UnlockMode = 'local' | 'fixed'

export type CalendarInput = {
  title: string
  from_name: string
  message: string
  start_date: string
  day_count: number
  layout: Layout
  unlock_mode: UnlockMode
  fixed_tz: string | null
}

export type CalendarSummary = CalendarInput & {
  id: number
  slug: string
  status: 'draft' | 'published' | 'disabled'
  created_at: string
  published_at: string | null
  share_url: string
  has_edit_link: boolean
  track_count: number
  placed_count: number
}

export type CalendarDetail = CalendarSummary & { tracks: Track[] }

export type PublicLink = { url: string; badge: Badge }

export type PublicTrack = {
  title: string
  artist: string
  artwork_url: string | null
  duration_ms: number | null
  note: string
  links: Partial<Record<PlatformKey, PublicLink>>
  embeds: Partial<Record<PlatformKey, string>>
  songlink_url: string | null
}

export type LockedTile = { day: number; state: 'locked'; unlock_at: string; booked: boolean }
export type UnlockedTile = { day: number; state: 'unlocked'; unlock_at: string; track: PublicTrack | null }
export type Tile = LockedTile | UnlockedTile

/** A calendar someone shared, opened with this invite on any of its devices. */
export type ReceivedCalendar = {
  slug: string
  title: string
  from_name: string
  start_date: string
  day_count: number
  opened_at: string
}

export type FriendCalendar = {
  slug: string
  title: string
  from_name: string
  message: string
  layout: Layout
  day_count: number
  start_date: string
  timezone: string
  server_now: string
  tiles: Tile[]
}

export type ScoreStats = { count: number; average: number | null; distribution: number[] }
export type TrackStats = ScoreStats & { track_id: number; opens: number }
export type CalendarStats = { opens: number; listeners: number; overall: ScoreStats; tracks: TrackStats[] }
