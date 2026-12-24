import { findClinic, hasPermission, type AccessSnapshot } from '@/convex/lib/accessRules'
import { getAllPermissions, type ClinicRole, type PermissionMap, type WorkspaceRole } from './types'

export interface EffectivePermissions {
  workspaceRole: WorkspaceRole | null
  clinicRole: ClinicRole | null
  permissions: PermissionMap
  clinicId: string
  workspaceId: string | null
}

/**
 * What a person can do in a clinic, for the screens to show or hide their buttons.
 *
 * Every permission is decided by the rule that guards the API. The map used to be built with another
 * order of precedence, so a permission changed by hand for one person could show a button that the
 * server refused, or hide one that worked.
 */
export function describePermissions(access: AccessSnapshot, clinicId: string): EffectivePermissions {
  const clinic = findClinic(access, clinicId)
  const workspaceId = clinic?.workspace_id != null ? String(clinic.workspace_id) : null
  const member = access.workspaceUsers.find(
    (row) => String(row.workspace_id) === workspaceId && row.is_active === true
  )
  const clinicMember = access.clinicUsers.find(
    (row) => String(row.clinic_id) === clinicId && row.is_active === true
  )

  return {
    workspaceRole: member?.role ?? null,
    clinicRole: clinicMember?.role ?? null,
    permissions: Object.fromEntries(
      getAllPermissions().map((permission) => [permission, hasPermission(access, clinicId, permission)])
    ) as PermissionMap,
    clinicId,
    workspaceId,
  }
}
