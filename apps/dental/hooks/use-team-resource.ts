'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'

export type TeamResult<T = unknown> = { success: true; data: T } | { success: false; error: string }

const EXPLAINED = new Set([
  'ACCESS_DENIED',
  'ALREADY_ACCEPTED',
  'ALREADY_INVITED',
  'ALREADY_IN_CLINIC',
  'ALREADY_MEMBER',
  'CANNOT_CHANGE_SELF',
  'CANNOT_GRANT',
  'CANNOT_MANAGE',
  'CLINIC_NOT_ALLOWED',
  'CUSTOM_ROLE_NOT_FOUND',
  'INVITATION_NOT_FOUND',
  'MEMBER_NOT_FOUND',
  'NOT_IN_WORKSPACE',
  'OWNER_PROTECTED',
  'RESEND_LIMIT',
  'ROLE_NAME_TAKEN',
])

/**
 * A list of the team and the changes sent to it. What goes wrong comes back already explained
 * in the language of the app.
 */
export function useTeamResource<T>(endpoint: string | null) {
  const t = useTranslations('team.errors')
  const tPermissions = useTranslations('permissions')
  const [data, setData] = useState<T | null>(null)
  const [failed, setFailed] = useState(false)

  const refetch = useCallback(async () => {
    if (!endpoint) return
    try {
      const response = await fetch(endpoint, { cache: 'no-store' })
      if (!response.ok) throw new Error(String(response.status))
      setData(await response.json())
      setFailed(false)
    } catch {
      setFailed(true)
    }
  }, [endpoint])

  useEffect(() => {
    setData(null)
    void refetch()
  }, [refetch])

  const explain = useCallback(
    (status: number, body: { code?: string; permissions?: string[]; uses?: number } | null) => {
      if (body?.code === 'CANNOT_GRANT' && body.permissions?.length) {
        const names = body.permissions.map((permission) => {
          const [resource, action] = permission.split('.')
          return `${tPermissions(`resources.${resource}`)} (${tPermissions(`actions.${action}`)})`
        })
        return t('CANNOT_GRANT_LIST', { permissions: names.join(', ') })
      }
      if (body?.code === 'ROLE_IN_USE') return t('ROLE_IN_USE', { count: body.uses ?? 1 })
      if (body?.code && EXPLAINED.has(body.code)) return t(body.code)
      return t(status === 403 ? 'ACCESS_DENIED' : 'FAILED')
    },
    [t, tPermissions]
  )

  const send = useCallback(
    async <R = unknown>(url: string, method: string, body?: unknown): Promise<TeamResult<R>> => {
      try {
        const response = await fetch(url, {
          method,
          ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}),
        })
        const payload = await response.json().catch(() => null)
        if (!response.ok) return { success: false, error: explain(response.status, payload) }
        await refetch()
        return { success: true, data: payload as R }
      } catch {
        return { success: false, error: t('FAILED') }
      }
    },
    [explain, refetch, t]
  )

  return { data, loading: Boolean(endpoint) && !data && !failed, failed: failed && !data, refetch, send }
}
