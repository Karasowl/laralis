/**
 * The Google Calendar account of a clinic. Its row holds the keys of that account: what
 * leaves the server is only calendarStatus.
 */
import {
  deleteConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { refreshAccessToken, type ClinicCalendarConfig, type GoogleTokens } from '@/lib/google-calendar'
import { toStoredRow } from '@/lib/snapshots'

const TABLE = 'clinic_google_calendar'
const RENEW_BEFORE_MS = 5 * 60 * 1000

/** A connection waits here between the permission of Google and choosing the calendar. */
const PENDING = 'pending_selection'

export async function readConnection(clinicId: string): Promise<ClinicCalendarConfig | null> {
  const [row] = (await listConvexDocumentsByClinic(TABLE, clinicId)) as Array<Record<string, unknown>>
  return row ? (toStoredRow(row) as unknown as ClinicCalendarConfig) : null
}

export function calendarStatus(connection: ClinicCalendarConfig | null) {
  const connected = Boolean(connection?.is_active)
  return {
    connected,
    config: connected && connection
      ? { calendar_id: connection.calendar_id, connected_email: connection.connected_email, is_active: true }
      : null,
  }
}

export async function saveTokens(clinicId: string, tokens: GoogleTokens, email: string): Promise<void> {
  const now = new Date().toISOString()
  const previous = await readConnection(clinicId)
  const id = previous?.id ?? crypto.randomUUID()
  await upsertConvexDocumentByLegacyId(TABLE, id, {
    ...(previous ? {} : { created_at: now }),
    id,
    clinic_id: clinicId,
    calendar_id: PENDING,
    access_token: tokens.access_token,
    refresh_token: tokens.refresh_token,
    token_expires_at: new Date(tokens.expires_at).toISOString(),
    connected_email: email,
    is_active: false,
    updated_at: now,
  })
}

export async function chooseCalendar(connection: ClinicCalendarConfig, calendarId: string): Promise<void> {
  await patchConvexDocumentByLegacyId(TABLE, connection.id, {
    calendar_id: calendarId,
    is_active: true,
    updated_at: new Date().toISOString(),
  })
}

export async function disconnect(clinicId: string): Promise<void> {
  const connection = await readConnection(clinicId)
  if (connection) await deleteConvexDocumentByLegacyId(TABLE, connection.id)
}

/** A key that works now. Google gives them for an hour. */
export async function accessKey(connection: ClinicCalendarConfig, now = Date.now()): Promise<string> {
  if (new Date(connection.token_expires_at).getTime() - now > RENEW_BEFORE_MS) return connection.access_token
  const tokens = await refreshAccessToken(connection.refresh_token)
  await patchConvexDocumentByLegacyId(TABLE, connection.id, {
    access_token: tokens.access_token,
    token_expires_at: new Date(tokens.expires_at).toISOString(),
  })
  return tokens.access_token
}

// Google sends the person back with a link that anybody can write. The cookie proves that
// this browser is the one that started, and for which clinic.
export const CONNECT_COOKIE = 'google_calendar_state'
export const CONNECT_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === 'production',
  // Lax: it has to come along when Google sends the person back.
  sameSite: 'lax',
  path: '/api/auth/google-calendar',
  maxAge: 10 * 60,
} as const

export const startedConnection = (state: string, clinicId: string) => `${state}.${clinicId}`

/** The clinic whose connection started in this browser with this state, or null. */
export function clinicOfConnection(state: string | null, cookie: string | undefined): string | null {
  const [expected, clinicId] = (cookie ?? '').split('.')
  return state && expected === state && clinicId ? clinicId : null
}
