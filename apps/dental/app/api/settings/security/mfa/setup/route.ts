import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/current-user'
import { loadMfaPreferences, saveMfaPreferences } from '@/lib/security/mfa-preferences'
import { encryptSecret, generateTotpSetup } from '@/lib/security/totp'

// QA route contract: @qa-self-service-route the signed-in person starts or cancels their two steps.
export const dynamic = 'force-dynamic'

/** Starts a setup. If the two steps were already on, they stay as they are until it is confirmed. */
export async function POST() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    if (!process.env.TOTP_ENCRYPTION_KEY) {
      return NextResponse.json({ error: 'Two-factor authentication is not configured', code: 'NOT_CONFIGURED' }, { status: 503 })
    }
    const setup = await generateTotpSetup(user.email)
    await saveMfaPreferences(user.id, {
      ...(await loadMfaPreferences(user.id)),
      two_factor_pending: { secret: encryptSecret(setup.secret), createdAt: new Date().toISOString() },
    })
    return NextResponse.json({ data: setup })
  } catch (error) {
    console.error('[settings/security/mfa/setup][POST]', error)
    return NextResponse.json({ error: 'Failed to initialize two-factor authentication' }, { status: 500 })
  }
}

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
