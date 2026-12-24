/** Roles that each workspace defines: validation and who is using them. */
import { z } from 'zod'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { CLINIC_ROLES, WORKSPACE_ROLES, isValidPermission } from '@/lib/permissions/types'
import type { StoredRow } from '@/lib/snapshots'
import { invitationStatus } from './invitations'
import { readWorkspaceRows } from './team'

export const customRoleFields = {
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(500).nullable(),
  base_role: z.string().nullable(),
  permissions: z.record(z.boolean()).refine((map) => Object.keys(map).every(isValidPermission), 'Unknown permission').nullable(),
}

/** The owner's roles cannot be the base of another one: they always have everything. */
export function isValidBaseRole(role: string | null | undefined, scope: unknown) {
  if (!role) return true
  if (role === 'owner' || role === 'super_admin') return false
  return role in (scope === 'clinic' ? CLINIC_ROLES : WORKSPACE_ROLES)
}

/** "Recepción de Fin de Semana" is stored as "recepcion-de-fin-de-semana". */
export function roleSlug(name: string) {
  return name
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)
}

export function isNameTaken(roles: StoredRow[], name: string, exceptId?: string) {
  const normalize = (value: unknown) => String(value).normalize('NFC').trim().toLowerCase()
  return roles.some((role) => role.id !== exceptId && normalize(role.name) === normalize(name))
}

/** People and pending invitations with this role. Without it they would lose every permission. */
export async function countRoleUses(roleId: string, workspaceId: string): Promise<number> {
  const [clinics, members, invitations] = await Promise.all([
    readWorkspaceRows('clinics', workspaceId),
    readWorkspaceRows('workspace_users', workspaceId),
    readWorkspaceRows('invitations', workspaceId),
  ])
  const clinicMembers = (
    await Promise.all(
      clinics.map((clinic) => listConvexDocumentsByClinic('clinic_users', clinic.id) as Promise<Array<Record<string, unknown>>>)
    )
  ).flat()
  const using = [...members, ...clinicMembers].filter((row) => row.custom_role_id === roleId && row.is_active === true)
  const invited = invitations.filter((row) => row.custom_role_id === roleId && invitationStatus(row) === 'pending')
  return new Set([...using.map((row) => row.user_id), ...invited.map((row) => row.email)]).size
}
