import type { TFunction } from 'i18next'
import { useCallback, useEffect, useState } from 'react'
import { api, ApiError } from '../shared/api'
import { wrongAddressText } from './errorText'
import type { Challenge, PowSolution } from '../shared/pow/solve'
import { solveChallenge } from '../shared/pow/solve'

export type SessionInfo = { active: boolean; can_create: boolean; uses_left: number; has_invite: boolean }

const SIGNED_OUT: SessionInfo = { active: false, can_create: false, uses_left: 0, has_invite: false }

async function fetchSession(): Promise<SessionInfo> {
  try {
    return await api<SessionInfo>('/session')
  } catch {
    return SIGNED_OUT
  }
}

export function useSession() {
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [version, setVersion] = useState(0)

  useEffect(() => {
    let cancelled = false
    const load = async () => {
      const info = await fetchSession()
      if (!cancelled) setSession(info)
    }
    void load()
    return () => {
      cancelled = true
    }
  }, [version])

  const refresh = useCallback(() => setVersion((current) => current + 1), [])
  return { session, refresh }
}

export async function proveWork(purpose: 'join' | 'edit'): Promise<PowSolution> {
  const challenge = await api<Challenge>(`/pow/challenge?purpose=${purpose}`)
  return solveChallenge(challenge)
}

export function describeError(error: unknown, t: TFunction): string {
  if (error instanceof ApiError) {
    if (error.code === 'wrong_base_url') return wrongAddressText(error, t)
    if (error.code === 'locked') {
      const seconds = Number(error.body.retry_after ?? 60)
      return t('errors.locked', { minutes: Math.max(1, Math.ceil(seconds / 60)) })
    }
    if (error.code === 'pow_invalid') return t('errors.retry')
    return t('errors.generic')
  }
  if (error instanceof TypeError) return t('errors.network')
  return t('errors.generic')
}
