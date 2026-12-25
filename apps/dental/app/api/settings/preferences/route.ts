import { NextRequest, NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { z } from 'zod'
import { getCurrentUser } from '@/lib/auth/current-user'
import { readUserSetting, writeUserSetting } from '@/lib/security/user-settings'
import { readJson, validateSchema } from '@/lib/validation'

// QA route contract: @qa-self-service-route the signed-in person reads and saves their preferences.
export const dynamic = 'force-dynamic'

const KEY = 'preferences'

const isTimeZone = (value: string) => {
  try {
    return Boolean(new Intl.DateTimeFormat('en', { timeZone: value }))
  } catch {
    return false
  }
}

const preferencesSchema = z.object({
  locale: z.enum(['es', 'en']),
  timezone: z.string().refine(isTimeZone, 'Unknown time zone'),
  theme: z.enum(['light', 'dark', 'system']),
  notifications: z.object({ email: z.boolean(), sms: z.boolean(), push: z.boolean() }),
})

/** Each value falls back by itself: one that is missing or wrong does not hide the others. */
const storedSchema = z.object({
  locale: preferencesSchema.shape.locale.catch('es'),
  timezone: preferencesSchema.shape.timezone.catch('America/Mexico_City'),
  theme: preferencesSchema.shape.theme.catch('system'),
  notifications: z
    .object({ email: z.boolean().catch(true), sms: z.boolean().catch(false), push: z.boolean().catch(false) })
    .catch({ email: true, sms: false, push: false }),
})

export async function GET() {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    return NextResponse.json({ data: storedSchema.parse((await readUserSetting(user.id, KEY)) ?? {}) })
  } catch (error) {
    console.error('[settings/preferences][GET]', error)
    return NextResponse.json({ error: 'Failed to load preferences' }, { status: 500 })
  }
}

export async function PUT(request: NextRequest) {
  try {
    const { user } = await getCurrentUser(cookies())
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    const body = await readJson(request)
    if ('error' in body) return body.error
    // The screen only sends the language and the theme. What it leaves out stays as it was stored
    const parsed = validateSchema(preferencesSchema.partial({ timezone: true, notifications: true }), body.data)
    if ('error' in parsed) return parsed.error
    await writeUserSetting(user.id, KEY, { ...(await readUserSetting(user.id, KEY)), ...parsed.data })
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('[settings/preferences][PUT]', error)
    return NextResponse.json({ error: 'Failed to update preferences' }, { status: 500 })
  }
}
