import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/current-user'
import { getAuthUserProfileById } from '@/lib/auth-user-profiles'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { findInvitation, invitationStatus, isInvitationBacked } from '@/lib/security/invitations'
import { acceptInvitation } from '@/lib/security/team-members'
import type { StoredRow } from '@/lib/snapshots'

// QA route contract: @qa-token-route public invitation lookup plus authenticated email-matched acceptance.
export const dynamic = 'force-dynamic'

type Params = { params: { token: string } }

const CLOSED = {
  accepted: 'Invitation already accepted',
  rejected: 'Invitation was rejected',
  expired: 'Invitation has expired',
}

/** The invitation if it can still be used. The secret token is the only credential. */
async function openInvitation(token: string): Promise<{ invitation: StoredRow } | { error: NextResponse }> {
  const invitation = await findInvitation(token)
  if (!invitation) {
    return { error: NextResponse.json({ error: 'Invitation not found', status: 'invalid' }, { status: 404 }) }
  }
  const status = invitationStatus(invitation)
  return status === 'pending'
    ? { invitation }
    : { error: NextResponse.json({ error: CLOSED[status], status }, { status: 400 }) }
}

async function nameOf(table: string, id: unknown) {
  const row = id ? ((await getConvexDocumentByLegacyId(table, String(id))) as Record<string, unknown> | null) : null
  return row ? { id: row.id, name: row.name } : null
}

/** GET /api/invitations/accept/[token] - What the person is invited to. Public. */
export async function GET(_request: NextRequest, { params }: Params) {
  try {
    const found = await openInvitation(params.token)
    if ('error' in found) return found.error
    const { invitation } = found

    const [workspace, clinic, inviter] = await Promise.all([
      nameOf('workspaces', invitation.workspace_id),
      nameOf('clinics', invitation.clinic_id),
      invitation.invited_by ? getAuthUserProfileById(String(invitation.invited_by)) : null,
    ])
    const { id, email, role, message, expires_at } = invitation
    return NextResponse.json({ invitation: { id, email, role, message, expires_at, workspace, clinic, inviter } })
  } catch (error) {
    console.error('[invitations] lookup:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

/** POST /api/invitations/accept/[token] - Joins the team. Only the invited email can. */
export async function POST(_request: NextRequest, { params }: Params) {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Authentication required' }, { status: 401 })

    const found = await openInvitation(params.token)
    if ('error' in found) return found.error
    const { invitation } = found

    if (user.email?.trim().toLowerCase() !== String(invitation.email).trim().toLowerCase()) {
      return NextResponse.json(
        {
          error: 'Email mismatch. Please sign in with the email address the invitation was sent to.',
          status: 'wrong_email',
          expected_email: invitation.email,
        },
        { status: 403 }
      )
    }
    if (!(await isInvitationBacked(invitation))) {
      return NextResponse.json({ error: 'The invitation is no longer valid', status: 'invalid' }, { status: 410 })
    }
    const result = await acceptInvitation(invitation, user.id)
    if (result === 'ALREADY_MEMBER') {
      return NextResponse.json({ error: 'You are already in this team', status: 'accepted' }, { status: 400 })
    }
    if (result === 'NO_CLINIC') {
      return NextResponse.json({ error: 'The clinic no longer exists', status: 'invalid' }, { status: 410 })
    }
    return NextResponse.json({
      success: true,
      message: 'Invitation accepted successfully',
      workspace_id: invitation.workspace_id,
      clinic_id: invitation.clinic_id,
    })
  } catch (error) {
    console.error('[invitations] accept:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
