import { NextRequest, NextResponse } from 'next/server'
import { patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import { findInvitation, invitationStatus } from '@/lib/security/invitations'

// QA route contract: @qa-token-route public invitation rejection by its secret token.
export const dynamic = 'force-dynamic'

const CLOSED = {
  accepted: 'Invitation was already accepted',
  rejected: 'Invitation was already rejected',
  expired: 'Invitation has expired',
}

/** POST /api/invitations/reject/[token] - Declines the invitation. Public. */
export async function POST(_request: NextRequest, { params }: { params: { token: string } }) {
  try {
    const invitation = await findInvitation(params.token)
    if (!invitation) return NextResponse.json({ error: 'Invitation not found', status: 'invalid' }, { status: 404 })
    const status = invitationStatus(invitation)
    if (status !== 'pending') return NextResponse.json({ error: CLOSED[status], status }, { status: 400 })

    await patchConvexDocumentByLegacyId('invitations', invitation.id, { rejected_at: new Date().toISOString() })
    return NextResponse.json({ success: true, message: 'Invitation rejected' })
  } catch (error) {
    console.error('[invitations] reject:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}
