import { NextRequest, NextResponse } from 'next/server'
import { getConvexDocumentByLegacyId, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { cannotGive, invitePath, newInvitationLink } from '@/lib/security/invitations'
import { teamActor, teamError } from '@/lib/security/team'
import { toStoredRow } from '@/lib/snapshots'

export const dynamic = 'force-dynamic'

const MAX_NEW_LINKS = 5

/**
 * POST /api/invitations/[id]/resend - A new link, valid for another seven days. The previous
 * one stops working.
 */
export async function POST(_request: NextRequest, { params }: { params: { id: string } }) {
  try {
    const actor = await teamActor('team.invite')
    if ('error' in actor) return actor.error

    const invitation = (await getConvexDocumentByLegacyId('invitations', params.id)) as Record<string, unknown> | null
    if (!invitation) return teamError(404, 'INVITATION_NOT_FOUND', 'Invitation not found')
    if (invitation.workspace_id !== actor.workspaceId) {
      return teamError(403, 'ACCESS_DENIED', 'Invitation not in this workspace')
    }
    if (invitation.accepted_at) return teamError(400, 'ALREADY_ACCEPTED', 'Cannot resend an accepted invitation')
    if (invitation.rejected_at) return teamError(400, 'ALREADY_REJECTED', 'Cannot resend a rejected invitation')
    const count = Number(invitation.resent_count ?? 0)
    if (count >= MAX_NEW_LINKS) {
      return teamError(
        400,
        'RESEND_LIMIT',
        'Maximum resend limit reached. Please cancel and create a new invitation.'
      )
    }

    const error = await cannotGive(actor, toStoredRow(invitation))
    if (error) return error

    const link = newInvitationLink()
    await patchConvexDocumentByLegacyId('invitations', params.id, {
      ...link,
      // From now on it is worth what this person can give.
      invited_by: actor.userId,
      resent_count: count + 1,
      last_resent_at: new Date().toISOString(),
    })
    return NextResponse.json({
      success: true,
      invitation: { id: params.id, email: invitation.email, expires_at: link.expires_at, resent_count: count + 1 },
      invite_path: invitePath(link.token),
    })
  } catch (error) {
    console.error('[invitations] resend:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
