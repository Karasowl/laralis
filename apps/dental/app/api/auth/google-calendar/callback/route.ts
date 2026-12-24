/**
 * Google sends the person here after asking for permission. The keys of the account are kept
 * and the next page asks which calendar to use.
 */
import { NextRequest, NextResponse } from 'next/server'
import { exchangeCodeForTokens, getUserEmail, listCalendars } from '@/lib/google-calendar'
import {
  clinicOfConnection,
  CONNECT_COOKIE,
  CONNECT_COOKIE_OPTIONS,
  saveTokens,
} from '@/lib/security/calendar-connection'
import { clinicActor } from '@/lib/security/clinic-actor'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const goTo = (path: string) => {
    const response = NextResponse.redirect(new URL(path, request.url))
    response.cookies.set(CONNECT_COOKIE, '', { ...CONNECT_COOKIE_OPTIONS, maxAge: 0 })
    return response
  }
  const fail = (reason: string) => goTo(`/settings/calendar?error=${reason}`)

  try {
    const { searchParams } = request.nextUrl
    if (searchParams.get('error')) return fail('denied')
    const code = searchParams.get('code')
    const clinicId = clinicOfConnection(searchParams.get('state'), request.cookies.get(CONNECT_COOKIE)?.value)
    if (!code || !clinicId) return fail('expired')
    const actor = await clinicActor('settings.edit', clinicId)
    if ('error' in actor) return fail('not_allowed')

    const tokens = await exchangeCodeForTokens(code)
    const [email, calendars] = await Promise.all([getUserEmail(tokens.access_token), listCalendars(tokens.access_token)])
    if (calendars.length === 0) return fail('no_calendars')
    await saveTokens(clinicId, tokens, email)
    return goTo('/settings/calendar/select')
  } catch (error) {
    console.error('OAuth callback error:', error)
    return fail('failed')
  }
}
