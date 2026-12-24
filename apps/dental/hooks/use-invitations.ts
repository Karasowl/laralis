'use client'

import { useCallback, useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { InvitationStatus, InvitationWithInviter, PermissionMap, Role, RoleScope } from '@/lib/permissions/types'
import { useTeamResource } from './use-team-resource'

export type TeamInvitation = InvitationWithInviter & { status: InvitationStatus }

interface CreateInvitationInput {
  email: string
  role: Role
  scope: RoleScope
  clinic_ids?: string[]
  custom_permissions?: PermissionMap | null
  custom_role_id?: string | null
  message?: string
}

/** The answer when a link is created. Nobody sends it: the person who invites has to share it. */
type NewLink = { invite_path: string }

/** Invitations of the workspace. With load: false it only sends changes, for dialogs. */
export function useInvitations({ load = true }: { load?: boolean } = {}) {
  const { data, loading, failed, refetch, send } = useTeamResource<{ invitations: TeamInvitation[] }>(
    load ? '/api/invitations?status=all' : null
  )

  const createInvitation = useCallback(
    (input: CreateInvitationInput) => send<NewLink>('/api/invitations', 'POST', input),
    [send]
  )
  const renewInvitation = useCallback((id: string) => send<NewLink>(`/api/invitations/${id}/resend`, 'POST'), [send])
  const cancelInvitation = useCallback((id: string) => send(`/api/invitations?id=${id}`, 'DELETE'), [send])

  return {
    invitations: data?.invitations ?? [],
    loading,
    failed,
    refetch,
    createInvitation,
    renewInvitation,
    cancelInvitation,
  }
}

interface InvitationDetails {
  id: string
  email: string
  role: Role
  message: string | null
  expires_at: string
  workspace: { id: string; name: string }
  clinic: { id: string; name: string } | null
  inviter: { full_name: string | null; email: string }
}

type Answer = { success: boolean; error?: string; workspace_id?: string; clinic_id?: string }

/** One invitation, for the page that its link opens. */
export function useInvitation(token: string) {
  const t = useTranslations('invite')
  const [invitation, setInvitation] = useState<InvitationDetails>()
  // "status" says why it cannot be used: accepted, rejected, expired or invalid.
  const [error, setError] = useState<{ status: string } | null>(null)

  const refetch = useCallback(async () => {
    try {
      const response = await fetch(`/api/invitations/accept/${token}`, { cache: 'no-store' })
      const body = await response.json()
      if (response.ok) setInvitation(body.invitation)
      setError(response.ok ? null : { status: body.status ?? 'invalid' })
    } catch {
      setError({ status: 'invalid' })
    }
  }, [token])

  useEffect(() => {
    void refetch()
  }, [refetch])

  const answer = useCallback(
    async (action: 'accept' | 'reject'): Promise<Answer> => {
      try {
        const response = await fetch(`/api/invitations/${action}/${token}`, { method: 'POST' })
        const body = await response.json().catch(() => ({}))
        if (response.ok) return { ...body, success: true }
        // Without a text the page shows its own. The one of the API is in English.
        return body.status === 'wrong_email'
          ? { success: false, error: t('wrongEmail', { email: body.expected_email }) }
          : { success: false }
      } catch {
        return { success: false }
      }
    },
    [t, token]
  )
  const accept = useCallback(() => answer('accept'), [answer])
  const reject = useCallback(() => answer('reject'), [answer])

  return { invitation, loading: !invitation && !error, error, refetch, accept, reject }
}
