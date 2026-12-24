/** Invitations to the team: who may create them, and what state each one is in. */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { findAuthUserIdByEmail } from '@/lib/auth-user-profiles'
import { getConvexDocumentByLegacyId, listConvexTable, upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { isValidPermission } from '@/lib/permissions/types'
import { checkGrant } from './grants'
import { invitationStatus } from './invitation-status'
import { isSuperRole } from './role-rules'
import { readWorkspaceRows, teamError, type TeamActor } from './team'

export { invitationStatus, type InvitationStatus } from './invitation-status'

const DAY_MS = 24 * 60 * 60 * 1000
const VALID_DAYS = 7

export const emailSchema = z.string().trim().toLowerCase().email()
export const permissionMapSchema = z
  .record(z.boolean())
  .refine((map) => Object.keys(map).every(isValidPermission), 'Unknown permission')

const ROLES = {
  workspace: ['admin', 'editor', 'viewer'],
  clinic: ['admin', 'doctor', 'assistant', 'receptionist', 'viewer'],
}

/** A new secret link. Whoever has it still has to sign in with the invited email. */
export function newInvitationLink(now = Date.now()) {
  return {
    token: crypto.randomUUID() + crypto.randomUUID().replace(/-/g, ''),
    expires_at: new Date(now + VALID_DAYS * DAY_MS).toISOString(),
  }
}

export const invitePath = (token: string) => `/invite/${token}`

export async function findInvitation(token: string): Promise<StoredRow | null> {
  const rows = (await listConvexTable('invitations')) as Array<Record<string, unknown>>
  const found = rows.find((row) => row.token === token)
  return found ? toStoredRow(found) : null
}

/** Its clinics that still exist. The first one is where the person gets a role, if it is of a clinic. */
export async function invitedClinics(invitation: StoredRow): Promise<string[]> {
  const invited = [invitation.clinic_id, ...((invitation.clinic_ids ?? []) as unknown[])].filter(Boolean).map(String)
  const clinics = await readWorkspaceRows('clinics', String(invitation.workspace_id))
  return Array.from(new Set(invited)).filter((id) => clinics.some((clinic) => clinic.id === id))
}

/** Why somebody cannot give today all that an invitation says, or null when they can. */
export async function cannotGive(actor: TeamActor, invitation: StoredRow): Promise<NextResponse | null> {
  const clinicIds = await invitedClinics(invitation)
  const grant = await checkGrant(actor, {
    scope: invitation.clinic_id ? 'clinic' : 'workspace',
    role: String(invitation.role),
    clinicIds,
    permissions: (invitation.custom_permissions ?? null) as Record<string, boolean> | null,
    customRoleId: (invitation.custom_role_id ?? null) as string | null,
  })
  if ('error' in grant) return grant.error
  // Without a list it opens every clinic, and they may be limited to some.
  return grant.clinicIds.length === clinicIds.length
    ? null
    : teamError(403, 'CLINIC_NOT_ALLOWED', 'You can only give access to your own clinics')
}

/**
 * An invitation is worth what its author can give today, and not the day they wrote it. Otherwise
 * somebody who leaves the team, or loses permissions, could come back through one they had ready.
 */
export async function isInvitationBacked(invitation: StoredRow): Promise<boolean> {
  const workspaceId = String(invitation.workspace_id)
  const [workspace, members, clinicIds] = await Promise.all([
    getConvexDocumentByLegacyId('workspaces', workspaceId) as Promise<Record<string, unknown> | null>,
    readWorkspaceRows('workspace_users', workspaceId),
    invitedClinics(invitation),
  ])
  if (!workspace) return false
  if (workspace.owner_id === invitation.invited_by) return true
  const membership = members.find((row) => row.user_id === invitation.invited_by && row.is_active === true)
  if (!membership) return false
  if (isSuperRole(membership.role)) return true

  const author: TeamActor = {
    userId: String(membership.user_id),
    clinicId: clinicIds[0] ?? '',
    workspaceId,
    membership,
    permission: 'team.invite',
    isSuperUser: false,
  }
  return !(await cannotGive(author, invitation))
}

export interface InvitationInput {
  email: string
  role: string
  scope: 'workspace' | 'clinic'
  clinicIds?: string[]
  permissions?: Record<string, boolean> | null
  customRoleId?: string | null
  message?: string | null
}

/** Creates the invitation if the actor may give everything it includes. */
export async function createInvitation(actor: TeamActor, input: InvitationInput): Promise<NextResponse> {
  const { email, role, scope } = input
  if (!ROLES[scope].includes(role)) return teamError(400, 'INVALID_ROLE', `Invalid role for ${scope} invitation`)

  const isClinicInvite = scope === 'clinic'
  const requested = input.clinicIds?.length ? input.clinicIds : isClinicInvite ? [actor.clinicId] : []
  const grant = await checkGrant(actor, {
    scope,
    role,
    clinicIds: requested,
    permissions: input.permissions,
    customRoleId: input.customRoleId,
  })
  if ('error' in grant) return grant.error

  const [invitations, members, invitedId] = await Promise.all([
    readWorkspaceRows('invitations', actor.workspaceId),
    readWorkspaceRows('workspace_users', actor.workspaceId),
    findAuthUserIdByEmail(email),
  ])
  if (invitedId && members.some((member) => member.user_id === invitedId && member.is_active === true)) {
    return teamError(400, 'ALREADY_MEMBER', 'User is already a member of this workspace')
  }
  const sameEmail = (row: StoredRow) => String(row.email).trim().toLowerCase() === email
  if (invitations.some((row) => sameEmail(row) && invitationStatus(row) === 'pending')) {
    return teamError(400, 'ALREADY_INVITED', 'An active invitation already exists for this email')
  }

  const link = newInvitationLink()
  const invitation = {
    id: crypto.randomUUID(),
    workspace_id: actor.workspaceId,
    clinic_id: isClinicInvite ? grant.clinicIds[0] : null,
    clinic_ids: grant.clinicIds,
    email,
    role,
    custom_role_id: input.customRoleId || null,
    ...link,
    invited_by: actor.userId,
    permissions: {},
    custom_permissions: input.permissions || null,
    message: input.message || null,
    resent_count: 0,
    last_resent_at: null,
    accepted_at: null,
    rejected_at: null,
    created_at: new Date().toISOString(),
  }
  await upsertConvexDocumentByLegacyId('invitations', invitation.id, invitation)

  return NextResponse.json({
    success: true,
    invitation: { id: invitation.id, email, role, expires_at: link.expires_at },
    // Nobody sends it yet: the person who invites has to deliver this link.
    invite_path: invitePath(link.token),
  })
}
