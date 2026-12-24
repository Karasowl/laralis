'use client'

import { useCallback } from 'react'
import type { ClinicMember, ClinicRole, PermissionMap } from '@/lib/permissions/types'
import { useTeamResource } from './use-team-resource'

export interface ClinicMemberChanges {
  role?: ClinicRole
  custom_permissions?: PermissionMap | null
  custom_role_id?: string | null
}

interface NewClinicMember extends ClinicMemberChanges {
  user_id: string
  role: ClinicRole
}

/** The team of one clinic. Waits until the clinic is known. */
export function useClinicMembers(clinicId?: string) {
  const query = `?clinicId=${clinicId}`
  const { data, loading, failed, refetch, send } = useTeamResource<{ members: ClinicMember[] }>(
    clinicId ? `/api/team/clinic-members${query}` : null
  )
  const addMember = useCallback(
    (member: NewClinicMember) => send(`/api/team/clinic-members${query}`, 'POST', member),
    [query, send]
  )
  const updateMember = useCallback(
    (id: string, changes: ClinicMemberChanges) => send(`/api/team/clinic-members/${id}${query}`, 'PUT', changes),
    [query, send]
  )
  const removeMember = useCallback(
    (id: string) => send(`/api/team/clinic-members/${id}${query}`, 'DELETE'),
    [query, send]
  )

  return {
    members: data?.members ?? [],
    loading: loading || !clinicId,
    failed,
    refetch,
    addMember,
    updateMember,
    removeMember,
  }
}
