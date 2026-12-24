import { NextRequest, NextResponse } from 'next/server'
import { loadMfaPreferences, saveMfaPreferences } from '@/lib/security/mfa-preferences'
import { generateRecoveryCodes } from '@/lib/security/totp'
import { codeRequest, invalidCode, matches } from '../code'

// QA route contract: @qa-self-service-route the signed-in person replaces their recovery codes.
export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  try {
    const received = await codeRequest(request)
    if ('error' in received) return received.error
    const preferences = await loadMfaPreferences(received.userId)
    const { two_factor: twoFactor } = preferences
    if (!twoFactor?.enabled || !twoFactor.secret) {
      return NextResponse.json({ error: 'Two-factor authentication is not enabled', code: 'NOT_ENABLED' }, { status: 409 })
    }
    if (!matches(twoFactor.secret, received.code)) return invalidCode()

    const { plain, hashed } = generateRecoveryCodes()
    await saveMfaPreferences(received.userId, { ...preferences, two_factor: { ...twoFactor, recoveryCodes: hashed } })
    return NextResponse.json({ data: { recoveryCodes: plain } })
  } catch (error) {
    console.error('[settings/security/mfa/recovery][POST]', error)
    return NextResponse.json({ error: 'Failed to regenerate recovery codes' }, { status: 500 })
  }
}
