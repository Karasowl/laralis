'use client'

import { useCallback } from 'react'
import type { CustomRoleTemplate, PermissionMap, RoleScope } from '@/lib/permissions/types'
import { useTeamResource } from './use-team-resource'

export interface CustomRoleInput {
  name: string
  description?: string | null
  base_role?: string | null
  permissions?: PermissionMap | null
}

/** Roles that this workspace defined, for the whole workspace or for a clinic. */
export function useCustomRoles(scope: RoleScope) {
  const { data, loading, failed, refetch, send } = useTeamResource<{ roles: CustomRoleTemplate[] }>(
    `/api/team/custom-roles?scope=${scope}`
  )
  const createRole = useCallback(
    (role: CustomRoleInput & { scope: RoleScope }) => send('/api/team/custom-roles', 'POST', role),
    [send]
  )
  const updateRole = useCallback(
    (id: string, changes: CustomRoleInput) => send(`/api/team/custom-roles/${id}`, 'PUT', changes),
    [send]
  )
  const deleteRole = useCallback((id: string) => send(`/api/team/custom-roles/${id}`, 'DELETE'), [send])

  return { roles: data?.roles ?? [], loading, failed, refetch, createRole, updateRole, deleteRole }
}
