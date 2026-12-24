/**
 * Who manages the team. Convex has no row level security: every route that reads or changes
 * memberships has to go through here. What they may give to others is in grants.ts.
 */
import { NextResponse } from 'next/server'
import { getConvexDocumentByLegacyId, listConvexDocumentsByWorkspace } from '@/lib/convex/server'
import type { Permission } from '@/lib/permissions'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { clinicActor } from './clinic-actor'
import { isSuperRole } from './role-rules'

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
