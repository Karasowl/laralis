import type { RowOfAnswer } from '@/lib/calendar/answer-request'
import { getClinicToday } from '@/lib/calendar/clinic-time'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import {
  findPatientByName,
  getNewContact,
  normalizeEmail,
  sharesContact,
  type PatientContact,
} from '@/lib/patients/contact-match'
import { idFromRequest } from '@/lib/patients/request-id'

type Row = Record<string, any>

export interface RequestPatient {
  id: string
  /** What the record does not get, because it has another one or it belongs to somebody else */
  contactNotes: string[]
  /** What the record needs saved, if anything */
  record: RowOfAnswer | null
  isNew: boolean
}

const idOf = (row: Row) => String(row.id ?? row.legacyId)

const contactOf = (booking: Row): PatientContact => ({
  name: booking.patient_name,
  email: booking.patient_email,
  phone: booking.patient_phone,
})

export function splitPatientName(patientName: string) {
  const parts = patientName.trim().split(/\s+/).filter(Boolean)
  return {
    firstName: parts[0] || '',
    lastName: parts.slice(1).join(' '),
  }
}

/**
 * The patient of the request: the one with that contact and name, else a new one. Saves nothing: the
 * record goes with the answer, so a request that somebody else rejected leaves no patient behind.
 */
export async function findRequestPatient(booking: Row, clinicId: string, now: string): Promise<RequestPatient> {
  const [patients, requests] = (await Promise.all([
    listConvexDocumentsByClinic('patients', clinicId),
    listConvexDocumentsByClinic('public_bookings', clinicId),
  ])) as Row[][]
  const contact = contactOf(booking)

  // A daughter who asks with the email of her mother has a record without it, because the email of
  // two patients can not be the same. The request that made that record still has it, also when its
  // appointment was deleted since, which is the only way a request ends as cancelled
  const askedBefore = requests
    .filter((request) => ['confirmed', 'cancelled'].includes(request.status) && sharesContact(contactOf(request), contact))
    .map((request) => request.patient_id)
  // The link of the request is one more way to get to a record, because it was made without seeing the others
  const reachable = patients.filter((patient) =>
    sharesContact(patient, contact) || [booking.patient_id, ...askedBefore].includes(idOf(patient))
  )
  const known = findPatientByName(reachable, booking.patient_name)

  // Two patients of a clinic can not have the same email
  const email = normalizeEmail(booking.patient_email)
  const isEmailTaken = patients.some((patient) => patient !== known && normalizeEmail(patient.email) === email)
  const { missing, notes: contactNotes } = getNewContact(known ?? {}, contact, isEmailTaken)

  if (known) {
    const id = idOf(known)
    const isMissingSomething = Object.keys(missing).length > 0
    const record = isMissingSomething ? { table: 'patients' as const, id, row: { ...missing, updated_at: now } } : null
    return { id, contactNotes, record, isNew: false }
  }

  const id = idFromRequest(clinicId, booking.id, 'patient')
  const { firstName, lastName } = splitPatientName(booking.patient_name)
  const row = {
    id,
    clinic_id: clinicId,
    first_name: firstName,
    last_name: lastName,
    email: missing.email ?? null,
    phone: missing.phone ?? null,
    notes: booking.patient_notes || null,
    // They have not come yet. It is recorded when the appointment is completed
    first_visit_date: null,
    acquisition_date: getClinicToday(new Date(booking.created_at || now)),
    created_at: now,
    updated_at: now,
  }
  return { id, contactNotes, record: { table: 'patients', id, row }, isNew: true }
}
