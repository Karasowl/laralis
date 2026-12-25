import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/current-user'
import { loadMfaPreferences, saveMfaPreferences } from '@/lib/security/mfa-preferences'
import { notAvailable } from '../code'

// QA route contract: @qa-self-service-route the signed-in person cancels a setup of their two steps.
export const dynamic = 'force-dynamic'

export const POST = notAvailable

export async function DELETE() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    await saveMfaPreferences(user.id, { ...(await loadMfaPreferences(user.id)), two_factor_pending: null })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[settings/security/mfa/setup][DELETE]', error)
    return NextResponse.json({ error: 'Failed to cancel the setup' }, { status: 500 })
  }
}
