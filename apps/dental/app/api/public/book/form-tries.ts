import { cameFromForm } from '@/lib/calendar/booking-request'
import {
  deleteConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'

type Booking = Record<string, any>

/** The ones from before the page counted them are the first */
const tryOf = (booking: Booking) => Number(booking.request_attempt ?? 1)

/** What the person can correct before sending it again */
const CORRECTED_FIELDS = ['patient_name', 'patient_email', 'patient_phone', 'patient_notes', 'patient_id', 'request_attempt']

/**
 * The first try can be written on top of the second one after the second one looked. What the second one
 * corrected stays apart in the same row: the first try does not bring this field, and so it does not erase it.
 */
export function withRetry(booking: Booking): Booking {
  if (tryOf(booking) === 1) return booking
  return { ...booking, last_retry: Object.fromEntries(CORRECTED_FIELDS.map((field) => [field, booking[field] ?? null])) }
}

/** What this form already saved, for whatever time */
export async function findSentByForm(clinicId: string, requestId: string): Promise<Booking[]> {
  const bookings = (await listConvexDocumentsByClinic('public_bookings', clinicId)) as Booking[]
  return bookings.filter((booking) => cameFromForm(booking, requestId))
}

/** One that hung arrives after the one that replaced it. The person only saw the answer of the last */
export const findLaterTry = (sent: Booking[], attempt: number): Booking | undefined =>
  sent.find((booking) => tryOf(booking) > attempt)

/** They never saw it saved, so it would hold its hour for nobody */
export async function deletePending(bookings: Booking[]): Promise<void> {
  const pending = bookings.filter((booking) => booking.status === 'pending')
  await Promise.all(pending.map((booking) => deleteConvexDocumentByLegacyId('public_bookings', booking.id)))
}

/**
 * When the connection comes back two tries can arrive at once, and neither finds the other one
 * saved. Called right after saving, leaves the last one. It is the answer when it was not this one.
 */
export async function keepLastTry(saved: Booking, requestId: string): Promise<Booking | undefined> {
  const sent = await findSentByForm(saved.clinic_id, requestId)
  const others = sent.filter((booking) => booking.id !== saved.id)

  const later = findLaterTry(sent, tryOf(saved))
  if (later) {
    if (later.id !== saved.id) await deleteConvexDocumentByLegacyId('public_bookings', saved.id)
    return later
  }

  const own = sent.find((booking) => booking.id === saved.id)
  if (own?.last_retry && tryOf(own.last_retry) > tryOf(saved)) {
    await patchConvexDocumentByLegacyId('public_bookings', saved.id, own.last_retry)
    return { ...own, ...own.last_retry }
  }

  await deletePending(others)
  // For the same time both are the same row, and the first one may have been written on top
  if (own && tryOf(own) < tryOf(saved)) {
    await upsertConvexDocumentByLegacyId('public_bookings', saved.id, saved)
  }
  return undefined
}
