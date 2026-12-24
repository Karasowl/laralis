/**
 * What somebody would be able to do with a role, and what a change gives them. The order is the
 * one of the rule that guards the API: what was changed by hand, then the role of the clinic,
 * then the one of the workspace.
 */
import { listConvexTable } from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { getAllPermissions } from '@/lib/permissions/types'

type Flags = Record<string, boolean>
export type Scope = 'workspace' | 'clinic'

export interface CustomRole {
  base_role?: unknown
  permissions?: unknown
}

export interface Access {
  role?: unknown
  /** Null when the custom role no longer exists: then the role says nothing. */
  customRole?: CustomRole | null
  permissions?: unknown
}

const flags = (value: unknown) => (value ?? {}) as Flags

/** Whether a permission is written out, instead of coming with the role. */
export const isWritten = ({ customRole, permissions }: Access, permission: string) =>
  flags(permissions)[permission] === true || flags(customRole?.permissions)[permission] === true

export async function readRoles() {
  const rows = (await listConvexTable('role_permissions', 10_000)) as Array<Record<string, unknown>>
  const answers = new Map<string, boolean>()
  for (const { scope, role, resource, action, allowed } of rows) {
    const key = `${scope}/${role}/${resource}.${action}`
    if (!answers.has(key)) answers.set(key, allowed === true || allowed === 'true')
  }
  const says = (scope: Scope, role: unknown, permission: string) => answers.get(`${scope}/${role}/${permission}`)

  const allows = (scope: Scope, access: Access, workspaceRole: unknown, permission: string): boolean =>
    flags(access.permissions)[permission] ??
    flags(access.customRole?.permissions)[permission] ??
    says(scope, access.customRole === undefined ? access.role : access.customRole?.base_role, permission) ??
    (scope === 'clinic' ? says('workspace', workspaceRole, permission) : undefined) ??
    false

  return {
    allows,
    /** What they can do after the change and could not do before. Without a "before", everything. */
    gained: (scope: Scope, before: Access | null, after: Access, workspaceRole: unknown): Permission[] =>
      getAllPermissions().filter(
        (permission) =>
          allows(scope, after, workspaceRole, permission) &&
          !(before && allows(scope, before, workspaceRole, permission))
      ),
  }
}
