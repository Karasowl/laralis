import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { changePassword, checkPassword, currentSessionId, MIN_PASSWORD_LENGTH } from '@/lib/security/account'
import { passwordProblem } from '@/lib/security/password-problem'
import { readJson, validateSchema } from '@/lib/validation'

// QA route contract: @qa-self-service-route the signed-in person changes their own password.
export const dynamic = 'force-dynamic'

const requestSchema = z.object({
  currentPassword: z.string().min(1),
  newPassword: z.string().min(MIN_PASSWORD_LENGTH).max(200),
})

export async function POST(request: NextRequest) {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(requestSchema, body.data)
    if ('error' in parsed) return parsed.error

    const { currentPassword, newPassword } = parsed.data
    const problem = passwordProblem(await checkPassword(request, user.email, currentPassword))
    if (problem) return problem
    const allClosed = await changePassword(user.email, newPassword, await currentSessionId())
    return NextResponse.json({ success: true, allClosed })
  } catch (error) {
    console.error('[account/password]', error)
    return NextResponse.json({ error: 'Failed to change the password' }, { status: 500 })
  }
}
