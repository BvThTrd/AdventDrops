import type { Badge, PlatformKey } from './types'

export type PlatformInfo = { key: PlatformKey; label: string; color: string }

export const PLATFORMS: readonly PlatformInfo[] = [
  { key: 'spotify', label: 'Spotify', color: '#1DB954' },
  { key: 'apple_music', label: 'Apple Music', color: '#FA2D48' },
  { key: 'youtube_music', label: 'YouTube Music', color: '#FF4E45' },
  { key: 'youtube', label: 'YouTube', color: '#FF0033' },
  { key: 'deezer', label: 'Deezer', color: '#A238FF' },
  { key: 'soundcloud', label: 'SoundCloud', color: '#FF5500' },
  { key: 'tidal', label: 'TIDAL', color: '#33FFEE' },
  { key: 'amazon_music', label: 'Amazon Music', color: '#25D1DA' },
]

export function platformLabel(key: string): string {
  return PLATFORMS.find((platform) => platform.key === key)?.label ?? key
}

export const BADGE_STYLES: Record<Badge, string> = {
  exact: 'border-white/60 text-ink',
  matched: 'border-white/30 text-body',
  search: 'border-dashed border-white/30 text-mute',
}

export const DOT = String.fromCharCode(0xb7)
