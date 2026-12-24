'use client'

import { useCallback } from 'react'
import type { PermissionMap, WorkspaceMember, WorkspaceRole } from '@/lib/permissions/types'
import { useTeamResource } from './use-team-resource'

export interface WorkspaceMemberChanges {
  role?: WorkspaceRole
  allowed_clinics?: string[]
  custom_permissions?: PermissionMap | null
  custom_role_id?: string | null
}

/** The team of the workspace. */
export function useWorkspaceMembers() {
  const { data, loading, failed, refetch, send } = useTeamResource<{ members: WorkspaceMember[] }>(
    '/api/team/workspace-members'
  )
  const updateMember = useCallback(
    (id: string, changes: WorkspaceMemberChanges) => send(`/api/team/workspace-members/${id}`, 'PUT', changes),
    [send]
  )
  const removeMember = useCallback((id: string) => send(`/api/team/workspace-members/${id}`, 'DELETE'), [send])

  return { members: data?.members ?? [], loading, failed, refetch, updateMember, removeMember }
}
