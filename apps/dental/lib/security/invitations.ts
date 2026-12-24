/** Invitations to the team: who may create them, and what state each one is in. */
import { NextResponse } from 'next/server'
import { z } from 'zod'
import { findAuthUserIdByEmail } from '@/lib/auth-user-profiles'
import { listConvexTable, upsertConvexDocumentByLegacyId } from '@/lib/convex/server'
import { toStoredRow, type StoredRow } from '@/lib/snapshots'
import { checkGrant, readWorkspaceRows, teamError, type TeamActor } from './team'

const DAY_MS = 24 * 60 * 60 * 1000
const VALID_DAYS = 7

export const emailSchema = z.string().trim().toLowerCase().email()
export const permissionMapSchema = z.record(z.boolean())

const ROLES = {
  workspace: ['admin', 'editor', 'viewer'],
  clinic: ['admin', 'doctor', 'assistant', 'receptionist', 'viewer'],
}

export type InvitationStatus = 'pending' | 'accepted' | 'rejected' | 'expired'

export function invitationStatus(invitation: StoredRow, now = Date.now()): InvitationStatus {
  if (invitation.accepted_at) return 'accepted'
  if (invitation.rejected_at) return 'rejected'
  return Date.parse(String(invitation.expires_at)) > now ? 'pending' : 'expired'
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
