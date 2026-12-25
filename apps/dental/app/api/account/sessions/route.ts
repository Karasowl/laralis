import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/current-user'
import { closeOtherSessions, currentSessionId } from '@/lib/security/account'

// QA route contract: @qa-self-service-route the signed-in person closes their other sessions.
export const dynamic = 'force-dynamic'

export async function DELETE() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const allClosed = await closeOtherSessions(user.email, await currentSessionId())
    return NextResponse.json({ success: true, allClosed })
  } catch (error) {
    console.error('[account/sessions]', error)
    return NextResponse.json({ error: 'Failed to close the sessions' }, { status: 500 })
  }
}
