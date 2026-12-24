import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { saveProfile, sessionWithProfile } from '@/lib/security/account'
import { readJson, validateSchema } from '@/lib/validation'

// QA route contract: @qa-self-service-route the signed-in person edits their own profile.
export const dynamic = 'force-dynamic'

const requestSchema = z.object({
  first_name: z.string().trim().max(100),
  last_name: z.string().trim().max(100),
  phone: z.string().trim().max(40),
})

export async function PUT(request: NextRequest) {
  try {
    const cookieStore = cookies()
    const { user } = await getCurrentUser(cookieStore)
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(requestSchema, body.data)
    if ('error' in parsed) return parsed.error

    const metadata = await saveProfile(user, parsed.data)
    const response = NextResponse.json({ data: metadata })
    const session = await sessionWithProfile(cookieStore, metadata)
    if (session) {
      response.cookies.set(session.name, session.value, {
        httpOnly: true,
        secure: process.env.NODE_ENV === 'production',
        sameSite: 'lax',
        path: '/',
        maxAge: session.maxAge,
      })
    }
    return response
  } catch (error) {
    console.error('[account/profile]', error)
    return NextResponse.json({ error: 'Failed to save the profile' }, { status: 500 })
  }
}
