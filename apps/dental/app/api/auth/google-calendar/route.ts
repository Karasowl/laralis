/**
 * The Google Calendar connection of the current clinic.
 *
 * GET: its status, `?action=connect` to get the page where Google asks for permission, or
 * `?action=calendars` to list the calendars of the account. DELETE: disconnect.
 */
import { NextRequest, NextResponse } from 'next/server'
import { getAuthUrl, listCalendars } from '@/lib/google-calendar'
import {
  accessKey,
  calendarStatus,
  CONNECT_COOKIE,
  CONNECT_COOKIE_OPTIONS,
  disconnect,
  readConnection,
  startedConnection,
} from '@/lib/security/calendar-connection'
import { clinicActor } from '@/lib/security/clinic-actor'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  try {
    const { searchParams } = request.nextUrl
    const action = searchParams.get('action')
    const actor = await clinicActor(action ? 'settings.edit' : 'settings.view', searchParams.get('clinicId'))
    if ('error' in actor) return actor.error
    const { clinicId } = actor

    if (action === 'connect') {
      if (!process.env.GOOGLE_CLIENT_ID || !process.env.GOOGLE_CLIENT_SECRET) {
        return NextResponse.json({ error: 'Google Calendar is not configured', code: 'NOT_CONFIGURED' }, { status: 503 })
      }
      const state = crypto.randomUUID()
      const response = NextResponse.json({ authUrl: getAuthUrl(state) })
      response.cookies.set(CONNECT_COOKIE, startedConnection(state, clinicId), CONNECT_COOKIE_OPTIONS)
      return response
    }

    const connection = await readConnection(clinicId)
    if (action !== 'calendars') return NextResponse.json(calendarStatus(connection))
    if (!connection) return NextResponse.json({ error: 'Not connected', code: 'NOT_CONNECTED' }, { status: 409 })
    const calendars = await listCalendars(await accessKey(connection))
    return NextResponse.json({ calendars, email: connection.connected_email })
  } catch (error) {
    console.error('Google Calendar API error:', error)
    return NextResponse.json({ error: 'Internal server error' }, { status: 500 })
  }
}

export async function DELETE(request: NextRequest) {
  try {
    const actor = await clinicActor('settings.edit', request.nextUrl.searchParams.get('clinicId'))
    if ('error' in actor) return actor.error
    await disconnect(actor.clinicId)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to disconnect calendar:', error)
    return NextResponse.json({ error: 'Failed to disconnect' }, { status: 500 })
  }
}
