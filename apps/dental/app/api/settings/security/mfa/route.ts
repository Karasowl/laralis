import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { getCurrentUser } from '@/lib/auth/current-user'
import { loadMfaPreferences, saveMfaPreferences } from '@/lib/security/mfa-preferences'

// QA route contract: @qa-self-service-route the signed-in person sees and removes their two steps.
export const dynamic = 'force-dynamic'

export async function GET() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const { two_factor: twoFactor, two_factor_pending: pending } = await loadMfaPreferences(user.id)
    return NextResponse.json({
      data: {
        enabled: Boolean(twoFactor?.enabled && twoFactor.secret),
        hasPendingSetup: Boolean(pending?.secret),
        recoveryCodesLeft: twoFactor?.recoveryCodes?.length ?? 0,
        lastVerifiedAt: twoFactor?.verifiedAt ?? null,
      },
    })
  } catch (error) {
    console.error('[settings/security/mfa][GET]', error)
    return NextResponse.json({ error: 'Failed to load two-factor status' }, { status: 500 })
  }
}

export async function DELETE() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const preferences = await loadMfaPreferences(user.id)
    // The secret and the codes are gone, not only switched off.
    await saveMfaPreferences(user.id, {
      ...preferences,
      two_factor: {
        enabled: false,
        verifiedAt: preferences.two_factor?.verifiedAt ?? null,
        disabledAt: new Date().toISOString(),
      },
      two_factor_pending: null,
    })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[settings/security/mfa][DELETE]', error)
    return NextResponse.json({ error: 'Failed to disable two-factor authentication' }, { status: 500 })
  }
}
