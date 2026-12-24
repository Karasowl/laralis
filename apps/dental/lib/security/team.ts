/**
 * Who manages the team, and what they may give to others. Convex has no row level security:
 * every route that reads or changes memberships has to go through here.
 */
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { resolveClinicContext } from '@/lib/clinic'
import { getConvexDocumentByLegacyId, listConvexDocumentsByWorkspace } from '@/lib/convex/server'
import { forbiddenIfMissingPermission, userHasPermission, type Permission } from '@/lib/permissions'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { listVisibleClinics } from './visible-clinics'

type Row = Record<string, unknown>
type Failure = { error: NextResponse }

export interface TeamActor {
  userId: string
  clinicId: string
  workspaceId: string
  /** The membership of who is asking. */
  membership: StoredRow
  /** The owner and super admins can give and take anything. */
  isSuperUser: boolean
}

const SUPER_ROLES = ['owner', 'super_admin']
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
  const context = await resolveClinicContext({ requestedClinicId: requested.clinicId ?? null, cookieStore: cookies() })
  if ('error' in context) {
    return { error: NextResponse.json({ error: context.error.message }, { status: context.error.status }) }
  }

  const { userId, clinicId } = context
  const denied = () => ({ error: teamError(403, 'ACCESS_DENIED', 'Access denied') })
  // resolveClinicContext falls back to another clinic of the person when this one is not theirs.
  if (requested.clinicId && requested.clinicId !== clinicId) return denied()

  const forbidden = await forbiddenIfMissingPermission(userId, clinicId, permission)
  if (forbidden) return { error: forbidden }

  const clinic = (await getConvexDocumentByLegacyId('clinics', clinicId)) as Row | null
  const workspaceId = clinic?.workspace_id ? String(clinic.workspace_id) : null
  if (!workspaceId) return { error: teamError(404, 'CLINIC_NOT_FOUND', 'Clinic not found') }
  // The permission was checked in this workspace, so it says nothing about another one.
  if (requested.workspaceId && requested.workspaceId !== workspaceId) return denied()

  const membership = (await readWorkspaceRows('workspace_users', workspaceId)).find(
    (row) => row.user_id === userId && row.is_active === true
  )
  if (!membership) return denied()
  return { userId, clinicId, workspaceId, membership, isSuperUser: SUPER_ROLES.includes(String(membership.role)) }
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

export interface Grant {
  scope: 'workspace' | 'clinic'
  role?: string | null
  customRoleId?: string | null
  permissions?: Record<string, boolean> | null
  /** An empty list means all the clinics of the workspace. */
  clinicIds?: string[]
  /** What the person already has. Leaving it as it is does not give anything. */
  current?: StoredRow
}

/**
 * Checks what somebody is about to receive: only clinics that the actor can open, only roles
 * of this workspace, and never a permission that the actor does not have.
 * Returns the clinics to store.
 */
export async function checkGrant(actor: TeamActor, grant: Grant): Promise<{ clinicIds: string[] } | Failure> {
  const visible = (await listVisibleClinics(actor.userId, [actor.workspaceId])).map((clinic) => clinic.id)
  const requested = Array.from(new Set(grant.clinicIds ?? []))
  if (requested.some((id) => !visible.includes(id))) {
    return { error: teamError(403, 'CLINIC_NOT_ALLOWED', 'You can only give access to your own clinics') }
  }
  const actorClinics = (actor.membership.allowed_clinics ?? []) as string[]
  // Who is limited to some clinics can only give those, even when asking for "all".
  const clinicIds = requested.length === 0 && actorClinics.length > 0 ? visible : requested

  let template: StoredRow | null = null
  if (grant.customRoleId && grant.customRoleId !== grant.current?.custom_role_id) {
    const document = (await getConvexDocumentByLegacyId('custom_role_templates', grant.customRoleId)) as Row | null
    template = document ? toStoredRow(document) : null
    if (template?.workspace_id !== actor.workspaceId || template.scope !== grant.scope || template.is_active === false) {
      return { error: teamError(400, 'CUSTOM_ROLE_NOT_FOUND', 'The custom role does not exist') }
    }
  }
  if (actor.isSuperUser) return { clinicIds }

  const role = grant.role === grant.current?.role ? null : grant.role
  if ([role, template?.base_role].includes('admin') && actor.membership.role !== 'admin') {
    return { error: teamError(403, 'CANNOT_GRANT', 'You cannot give a role above yours') }
  }
  const granted = [template?.permissions, grant.permissions].flatMap((map) =>
    Object.entries((map ?? {}) as Record<string, boolean>)
      .filter(([, allowed]) => allowed)
      .map(([permission]) => permission)
  )
  const already = (grant.current?.custom_permissions ?? {}) as Record<string, boolean>
  const wanted = Array.from(new Set(granted)).filter((permission) => !already[permission]) as Permission[]
  const has = await Promise.all(wanted.map((permission) => userHasPermission(actor.userId, actor.clinicId, permission)))
  const missing = wanted.filter((_, index) => !has[index])
  if (missing.length > 0) {
    return {
      error: teamError(403, 'CANNOT_GRANT', 'You cannot give permissions that you do not have', { permissions: missing }),
    }
  }
  return { clinicIds }
}
