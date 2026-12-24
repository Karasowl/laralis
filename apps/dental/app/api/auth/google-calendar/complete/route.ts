/**
 * POST: the person chose which calendar of the account to use.
 */
import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { listCalendars } from '@/lib/google-calendar'
import { accessKey, chooseCalendar, readConnection } from '@/lib/security/calendar-connection'
import { clinicActor } from '@/lib/security/clinic-actor'
import { readJson, validateSchema } from '@/lib/validation'

export const dynamic = 'force-dynamic'

const requestSchema = z.object({ calendarId: z.string().min(1) })

export async function POST(request: NextRequest) {
  try {
    const actor = await clinicActor('settings.edit')
    if ('error' in actor) return actor.error
    const body = await readJson(request)
    if ('error' in body) return body.error
    const parsed = validateSchema(requestSchema, body.data)
    if ('error' in parsed) return parsed.error
    const { calendarId } = parsed.data

    const connection = await readConnection(actor.clinicId)
    if (!connection) return NextResponse.json({ error: 'Not connected', code: 'NOT_CONNECTED' }, { status: 409 })
    const calendars = await listCalendars(await accessKey(connection))
    if (!calendars.some((calendar) => calendar.id === calendarId)) {
      return NextResponse.json({ error: 'Unknown calendar' }, { status: 400 })
    }
    await chooseCalendar(connection, calendarId)
    return NextResponse.json({ success: true })
  } catch (error) {
    console.error('Failed to complete calendar connection:', error)
    return NextResponse.json({ error: 'Failed to complete connection' }, { status: 500 })
  }
}
