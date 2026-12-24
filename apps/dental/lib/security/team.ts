/**
 * Who manages the team, and what they may give to others. Convex has no row level security:
 * every route that reads or changes memberships has to go through here.
 */
import { NextResponse } from 'next/server'
import { getConvexDocumentByLegacyId, listConvexDocumentsByWorkspace } from '@/lib/convex/server'
import { userHasPermission, type Permission } from '@/lib/permissions'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { clinicActor } from './clinic-actor'
import { isWritten, readRoles, type Access, type CustomRole, type Scope } from './role-gains'
import { listVisibleClinics } from './visible-clinics'

type Row = Record<string, unknown>
type Failure = { error: NextResponse }

export interface TeamActor {
  userId: string
  clinicId: string
  workspaceId: string
  /** The membership of who is asking. */
  membership: StoredRow
  /** What they are using, checked in the clinic they are working with. */
  permission: Permission
  /** The owner and super admins can give and take anything. */
  isSuperUser: boolean
}

const SUPER_ROLES = ['owner', 'super_admin']
export const isSuperRole = (role: unknown) => SUPER_ROLES.includes(String(role))
const RANKS = ['viewer', 'editor', 'admin', 'super_admin', 'owner']

/** An error with a code that the screen can explain in its own language. */
export function teamError(status: number, code: string, error: string, details: Row = {}) {
  return NextResponse.json({ error, code, ...details }, { status })
}

export async function readWorkspaceRows(table: string, workspaceId: string): Promise<StoredRow[]> {
  return ((await listConvexDocumentsByWorkspace(table, workspaceId)) as Row[]).map(toStoredRow)
}

/** Resolves who is asking and checks the permission in the clinic they are working with. */
export async function teamActor(
  permission: Permission,
  requested: { clinicId?: string | null; workspaceId?: string | null } = {}
): Promise<TeamActor | Failure> {
  const asked = await clinicActor(permission, requested.clinicId)
  if ('error' in asked) return asked
  const { userId, clinicId } = asked
  const denied = () => ({ error: teamError(403, 'ACCESS_DENIED', 'Access denied') })

  const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as Row | null
  const workspaceId = clinic?.workspace_id ? String(clinic.workspace_id) : null
  if (!workspaceId) return { error: teamError(404, 'CLINIC_NOT_FOUND', 'Clinic not found') }
  // The permission was checked in this workspace, so it says nothing about another one.
  if (requested.workspaceId && requested.workspaceId !== workspaceId) return denied()

  const membership = (await readWorkspaceRows('workspace_users', workspaceId)).find(
    (row) => row.user_id === userId && row.is_active === true
  )
  if (!membership) return denied()
  return { userId, clinicId, workspaceId, membership, permission, isSuperUser: isSuperRole(membership.role) }
}

/** Nobody changes the owner, themselves, or somebody with a higher role. */
export function managementError(actor: TeamActor, target: { userId: unknown; workspaceRole: unknown }) {
  if (target.workspaceRole === 'owner') return teamError(403, 'OWNER_PROTECTED', 'The owner cannot be changed')
  if (target.userId === actor.userId) return teamError(403, 'CANNOT_CHANGE_SELF', 'You cannot change your own access')
  const rank = (role: unknown) => RANKS.indexOf(String(role))
  if (rank(actor.membership.role) < rank(target.workspaceRole)) {
    return teamError(403, 'CANNOT_MANAGE', 'You cannot change somebody with a higher role')
  }
  return null
}

const allowedClinics = (membership?: StoredRow) => (membership?.allowed_clinics ?? []) as string[]

/** The clinics of a list that exist. An empty list means all of them. */
async function existingClinics(workspaceId: string, clinicIds: string[]): Promise<string[]> {
  const all = (await readWorkspaceRows('clinics', workspaceId)).map((clinic) => clinic.id)
  return clinicIds.length > 0 ? all.filter((id) => clinicIds.includes(id)) : all
}

/** A permission that the actor has in one clinic says nothing about the others. */
export async function holdsEverywhere(actor: TeamActor, clinicIds: string[]): Promise<boolean> {
  if (actor.isSuperUser) return true
  const clinics = await existingClinics(actor.workspaceId, clinicIds)
  const held = await Promise.all(clinics.map((id) => userHasPermission(actor.userId, id, actor.permission)))
  return held.every(Boolean)
}

export interface Grant {
  scope: Scope
  role?: string | null
  customRoleId?: string | null
  permissions?: Record<string, boolean> | null
  /** An empty list means all the clinics of the workspace. */
  clinicIds?: string[]
  /** What the person already has. What is not in the grant stays like this. */
  current?: StoredRow
  /** Their role in the workspace, which decides what a clinic role leaves open. */
  workspaceRole?: unknown
}

/** A custom role by its id, or null. Without id there is none to look for. */
async function readCustomRole(id: unknown): Promise<(StoredRow & CustomRole) | null | undefined> {
  if (!id) return undefined
  const document = (await getConvexDocumentByLegacyId('custom_role_templates', String(id))) as Row | null
  return document ? toStoredRow(document) : null
}

/**
 * Checks what somebody is about to receive: only clinics that the actor can open, only roles
 * of this workspace, and never something that the actor cannot do.
 * Returns the clinics to store.
 */
export async function checkGrant(actor: TeamActor, grant: Grant): Promise<{ clinicIds: string[] } | Failure> {
  const { scope, current } = grant
  const clinicNotAllowed = () => ({
    error: teamError(403, 'CLINIC_NOT_ALLOWED', 'You can only give access to your own clinics'),
  })
  const cannotGrant = (message: string, details?: Row) => ({ error: teamError(403, 'CANNOT_GRANT', message, details) })

  const visible = (await listVisibleClinics(actor.userId, [actor.workspaceId])).map((clinic) => clinic.id)
  const requested = Array.from(new Set(grant.clinicIds ?? []))
  if (requested.some((id) => !visible.includes(id))) return clinicNotAllowed()
  // Who is limited to some clinics can only give those, even when asking for "all".
  const isLimited = allowedClinics(actor.membership).length > 0
  const clinicIds = requested.length === 0 && isLimited ? visible : requested
  if (isLimited && clinicIds.length === 0) return clinicNotAllowed()

  const changesCustomRole = grant.customRoleId !== undefined && grant.customRoleId !== current?.custom_role_id
  const customRole = await readCustomRole(changesCustomRole ? grant.customRoleId : current?.custom_role_id)
  const isUsable =
    customRole?.workspace_id === actor.workspaceId && customRole.scope === scope && customRole.is_active !== false
  if (changesCustomRole && grant.customRoleId && !isUsable) {
    return { error: teamError(400, 'CUSTOM_ROLE_NOT_FOUND', 'The custom role does not exist') }
  }
  if (actor.isSuperUser) return { clinicIds }

  // Without a list, the clinics are the ones that the person already has.
  const reach = grant.clinicIds === undefined && current ? allowedClinics(current) : clinicIds
  if (!(await holdsEverywhere(actor, reach))) return clinicNotAllowed()

  const role = grant.role === undefined ? current?.role : grant.role
  const newRole = role === current?.role ? null : role
  if ([newRole, changesCustomRole && customRole?.base_role].includes('admin') && actor.membership.role !== 'admin') {
    return cannotGrant('You cannot give a role above yours')
  }

  const roles = await readRoles()
  const after: Access = {
    role,
    customRole,
    permissions: grant.permissions === undefined ? current?.custom_permissions : grant.permissions,
  }
  const before: Access | null = current
    ? {
        role: current.role,
        customRole: changesCustomRole ? await readCustomRole(current.custom_role_id) : customRole,
        permissions: current.custom_permissions,
      }
    : null
  const workspaceRole = grant.workspaceRole ?? (role === 'viewer' ? 'viewer' : 'editor')
  // An administrator may hire a doctor, who can do some things that administrators never could.
  const comesWithTheJob = (permission: Permission) =>
    actor.membership.role === 'admin' &&
    !isWritten(after, permission) &&
    !roles.allows('workspace', { role: 'admin' }, null, permission)

  const missing = new Set<Permission>()
  await Promise.all(
    (await existingClinics(actor.workspaceId, reach)).map(async (clinicId) => {
      const already = allowedClinics(current)
      const hadIt = before && (already.length === 0 || already.includes(clinicId)) ? before : null
      const gained = roles.gained(scope, hadIt, after, workspaceRole).filter((permission) => !comesWithTheJob(permission))
      const has = await Promise.all(gained.map((permission) => userHasPermission(actor.userId, clinicId, permission)))
      gained.forEach((permission, index) => {
        if (!has[index]) missing.add(permission)
      })
    })
  )
  if (missing.size > 0) {
    return cannotGrant('You cannot give permissions that you do not have', { permissions: Array.from(missing).sort() })
  }
  return { clinicIds }
}
