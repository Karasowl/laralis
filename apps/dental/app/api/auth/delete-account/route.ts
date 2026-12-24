import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { accountContents, checkPassword, deleteAccount } from '@/lib/security/account'
import { passwordProblem } from '@/lib/security/password-problem'
import { clearSessionCookies } from '@/lib/security/session-cookies'
import { readJson, validateSchema } from '@/lib/validation'

// QA route contract: @qa-self-service-route the signed-in person deletes their own account.
export const dynamic = 'force-dynamic'
export const maxDuration = 300

const requestSchema = z.object({ password: z.string().min(1) })

/** What the person would lose. */
export async function GET() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.json({ workspaces: await accountContents(user.id) })
  } catch (error) {
    console.error('Error reading the contents of the account:', error)
    return NextResponse.json({ error: 'Failed to read the account' }, { status: 500 })
  }
}

/** The password proves that it is the person, and not someone who found their session open. */
export async function DELETE(request: NextRequest) {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user?.email) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(requestSchema, body.data)
    if ('error' in parsed) return parsed.error
    const problem = passwordProblem(await checkPassword(request, user.email, parsed.data.password))
    if (problem) return problem

    await deleteAccount(user.id)
    return clearSessionCookies(NextResponse.json({ message: 'Account successfully deleted' }))
  } catch (error) {
    console.error('Error deleting account:', error)
    return NextResponse.json({ error: 'Failed to delete account' }, { status: 500 })
  }
}
