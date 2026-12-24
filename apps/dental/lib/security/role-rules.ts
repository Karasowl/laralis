/**
 * What a person can do in a clinic, or could do after a change that is not stored yet. The order
 * is the one of the rule that guards the API (convex/authBridge.ts, userHasPermission): what was
 * written by hand in the workspace, then in the clinic, then the role of the clinic, then the one
 * of the workspace.
 */
import { listConvexDocumentsByWorkspace, listConvexTable } from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { getAllPermissions } from '@/lib/permissions/types'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'

type Row = Record<string, unknown>
export type Scope = 'workspace' | 'clinic'

/** A row of workspace_users or clinic_users, stored or about to be: its role, custom role and permissions. */
export type Access = Row

/** Both halves of a person in one clinic. */
export interface Person {
  workspace: Access
  clinic?: Access | null
}

const flag = (map: unknown, permission: string) => (map as Record<string, boolean> | null | undefined)?.[permission]
export const isSuperRole = (role: unknown) => role === 'owner' || role === 'super_admin'

export interface Rules {
  can(person: Person, permission: string): boolean
  /** Written out for this person or in their custom role, instead of coming with a role. */
  isWritten(person: Person, permission: string): boolean
  /** Forbidden to this person by hand, or by a custom role, and not only by a plain role. */
  isTakenAway(person: Person, permission: string): boolean
  /** Whether the plain role of administrator includes it. */
  isOfAdmins(permission: string): boolean
  isAdmin(workspace: Access): boolean
}

/** The rules of a workspace. The second function gives the same ones with another version of a custom role. */
export async function readRules(workspaceId: string): Promise<{ rules: Rules; rulesWith(role: StoredRow): Rules }> {
  const [grants, roles] = await Promise.all([
    listConvexTable('role_permissions', 10_000) as Promise<Row[]>,
    listConvexDocumentsByWorkspace('custom_role_templates', workspaceId) as Promise<Row[]>,
  ])
  const answers = new Map<string, boolean>()
  for (const { scope, role, resource, action, allowed } of grants) {
    const key = `${scope}/${role}/${resource}.${action}`
    if (!answers.has(key)) answers.set(key, allowed === true || allowed === 'true')
  }
  const says = (scope: Scope, role: unknown, permission: string) => answers.get(`${scope}/${role}/${permission}`)

  const build = (customRoles: StoredRow[]): Rules => {
    const customRole = (scope: Scope, access?: Access | null) =>
      access?.custom_role_id
        ? customRoles.find((role) => role.id === access.custom_role_id && role.scope === scope && role.is_active === true)
        : undefined
    const byRole = (scope: Scope, access: Access | null | undefined, permission: string) => {
      if (!access?.custom_role_id) return says(scope, access?.role, permission)
      const role = customRole(scope, access)
      return role && (flag(role.permissions, permission) ?? says(scope, role.base_role, permission))
    }
    /** Everything written by hand about a permission, wherever it is. */
    const written = ({ workspace, clinic }: Person, permission: string) =>
      [
        workspace.custom_permissions,
        clinic?.custom_permissions,
        customRole('workspace', workspace)?.permissions,
        customRole('clinic', clinic)?.permissions,
      ].map((map) => flag(map, permission))

    return {
      can: ({ workspace, clinic }, permission) =>
        isSuperRole(workspace.role) ||
        (flag(workspace.custom_permissions, permission) ??
          flag(clinic?.custom_permissions, permission) ??
          byRole('clinic', clinic, permission) ??
          byRole('workspace', workspace, permission) ??
          false),
      isWritten: (person, permission) => written(person, permission).includes(true),
      isTakenAway: (person, permission) =>
        written(person, permission).includes(false) ||
        (Boolean(person.clinic?.custom_role_id) && byRole('clinic', person.clinic, permission) === false),
      isOfAdmins: (permission) => says('workspace', 'admin', permission) === true,
      isAdmin: (workspace) =>
        (workspace.custom_role_id ? customRole('workspace', workspace)?.base_role : workspace.role) === 'admin',
    }
  }

  const stored = roles.map(toStoredRow)
  return {
    rules: build(stored),
    rulesWith: (role) => build([...stored.filter((other) => other.id !== role.id), role]),
  }
}

/** What they can do after a change and could not do before. Somebody new could do nothing. */
export function permissionsGained(before: ((permission: string) => boolean) | null, after: (permission: string) => boolean) {
  return getAllPermissions().filter((permission) => after(permission) && !before?.(permission)) as Permission[]
}
