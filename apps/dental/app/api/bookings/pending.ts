import { readFixedCostPerMinuteCents } from '@/app/api/services/clinic-costs'
import { appointmentIdOf, isRequestOver } from '@/lib/calendar/booking-request'
import { getClinicNow } from '@/lib/calendar/clinic-time'
import { checkConflicts, onlineRequestId } from '@/lib/calendar/conflict-detection'
import type { PendingRequest, RequestCheck } from '@/lib/calendar/pending-request'
import {
  findById,
  getRequestMinutes,
  getRequestPriceCents,
  listAppointments,
  normalizeTime,
  readScheduleRows,
} from '@/lib/calendar/schedule'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { listPatientOptions } from './request-patient'

type Row = Record<string, any>

/**
 * Every request that nobody answered, whatever its month and however old. Only with what the
 * calendar shows: the address and the browser of whoever asked stay in the database.
 */
export async function listPendingRequests(clinicId: string, withContact: boolean): Promise<PendingRequest[]> {
  const bookings = (await listConvexDocumentsByClinic('public_bookings', clinicId)) as Row[]
  const pending = bookings.filter((booking) => booking.status === 'pending')
  if (pending.length === 0) return []

  const [services, publishedServices] = (await Promise.all([
    listConvexDocumentsByClinic('services', clinicId),
    listConvexDocumentsByClinic('public_booking_services', clinicId),
  ])) as Row[][]
  const now = getClinicNow()

  return pending.map((booking) => {
    const service = findById(services, booking.service_id)
    const priceCents = getRequestPriceCents(booking, service)
    const currentPriceCents = service ? Number(service.price_cents || 0) : priceCents
    return {
      id: String(booking.id ?? booking.legacyId),
      status: 'pending',
      patient_name: booking.patient_name,
      patient_phone: (withContact && booking.patient_phone) || null,
      patient_email: (withContact && booking.patient_email) || null,
      patient_notes: booking.patient_notes || null,
      requested_date: booking.requested_date,
      requested_time: normalizeTime(booking.requested_time) ?? '',
      minutes: getRequestMinutes(booking, { services, publishedServices }),
      service_name: service?.name ?? null,
      price_cents: priceCents,
      current_price_cents: currentPriceCents === priceCents ? null : currentPriceCents,
      created_at: booking.created_at ?? null,
      is_over: isRequestOver(booking, now),
    }
  })
}

export async function checkRequest(booking: Row, clinicId: string, withContact: boolean): Promise<RequestCheck> {
  const { status } = booking
  // Its own appointment has that hour now
  if (status !== 'pending') return { status, conflicts: [], patients: [], costs_missing: false }

  const [rows, costPerMinuteCents] = await Promise.all([readScheduleRows(clinicId), readFixedCostPerMinuteCents(clinicId)])
  const asked = {
    date: booking.requested_date,
    time: normalizeTime(booking.requested_time) ?? '',
    duration_minutes: getRequestMinutes(booking, rows),
  }
  // A late try of the form can bring back one that was confirmed. Its own appointment does not take its hour
  const ownId = appointmentIdOf(booking)
  const others = listAppointments(rows, asked.date).filter(({ id }) => id !== ownId)
  const { conflicts } = checkConflicts(asked, others, onlineRequestId(booking.id))
  return {
    status,
    conflicts,
    patients: listPatientOptions(booking, rows, withContact),
    costs_missing: costPerMinuteCents <= 0,
  }
}
