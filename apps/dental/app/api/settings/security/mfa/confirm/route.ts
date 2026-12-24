import { NextRequest, NextResponse } from 'next/server'
import { loadMfaPreferences, saveMfaPreferences } from '@/lib/security/mfa-preferences'
import { generateRecoveryCodes } from '@/lib/security/totp'
import { codeRequest, invalidCode, matches } from '../code'

// QA route contract: @qa-self-service-route the signed-in person turns on their two steps.
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    const received = await codeRequest(request)
    if ('error' in received) return received.error
    const preferences = await loadMfaPreferences(received.userId)
    const secret = preferences.two_factor_pending?.secret
    if (!secret) return NextResponse.json({ error: 'No pending setup', code: 'NO_PENDING_SETUP' }, { status: 409 })
    if (!matches(secret, received.code)) return invalidCode()

    const { plain, hashed } = generateRecoveryCodes()
    await saveMfaPreferences(received.userId, {
      ...preferences,
      two_factor: { enabled: true, secret, recoveryCodes: hashed, verifiedAt: new Date().toISOString(), disabledAt: null },
      two_factor_pending: null,
    })
    return NextResponse.json({ data: { recoveryCodes: plain } })
  } catch (error) {
    console.error('[settings/security/mfa/confirm][POST]', error)
    return NextResponse.json({ error: 'Failed to enable two-factor authentication' }, { status: 500 })
  }
}
