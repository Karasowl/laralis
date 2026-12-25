import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { decryptSecret, verifyTotpToken } from '@/lib/security/totp'
import { readJson } from '@/lib/validation'

const requestSchema = z.object({ code: z.string().transform((code) => code.replace(/\s/g, '')).pipe(z.string().regex(/^\d{6}$/)) })

export const invalidCode = () => NextResponse.json({ error: 'Invalid verification code', code: 'INVALID_CODE' }, { status: 400 })

/** Who is asking and the six digits of their app. */
export async function codeRequest(request: NextRequest): Promise<{ userId: string; code: string } | { error: NextResponse }> {
  const { user } = await getCurrentUser(cookies())
  if (!user) return { error: NextResponse.json({ error: 'Unauthorized' }, { status: 401 }) }
  const body = await readJson(request)
  if ('error' in body) return { error: body.error }
  const parsed = requestSchema.safeParse(body.data)
  return parsed.success ? { userId: user.id, code: parsed.data.code } : { error: invalidCode() }
}

/** What the routes that would turn on the two steps answer for now. */
export async function notAvailable() {
  const { user } = await getCurrentUser(cookies())
  if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
  return NextResponse.json({ error: 'Not available', code: 'NOT_AVAILABLE' }, { status: 410 })
}

export const matches = (encryptedSecret: string, code: string) => verifyTotpToken(decryptSecret(encryptedSecret), code)
