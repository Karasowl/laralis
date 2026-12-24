import { normalizeSearchText } from '@/convex/treatmentList'
import type { RowOfAnswer } from '@/lib/calendar/answer-request'
import { getClinicToday } from '@/lib/calendar/clinic-time'
import type { PatientOption } from '@/lib/calendar/pending-request'
import type { ScheduleRows } from '@/lib/calendar/schedule'
import { listConvexDocumentsByClinic } from '@/lib/convex/server'
import { answersTo, getNewContact, normalizeEmail, sharesContact, type PatientContact } from '@/lib/patients/contact-match'
import { idFromRequest } from '@/lib/patients/request-id'

type Row = Record<string, any>

export interface RequestPatient {
  id: string
  /** What the record does not get, because it has another one or it belongs to somebody else */
  contactNotes: string[]
  /** What the record needs saved, if anything */
  record: RowOfAnswer | null
}

const idOf = (row: Row) => String(row.id ?? row.legacyId)

const nameOf = (patient: Row) => `${patient.first_name ?? ''} ${patient.last_name ?? ''}`.trim()

/** The same for the same words, in whatever order, with or without accents and hyphens */
const nameKey = (name: string) =>
  normalizeSearchText(name).split(/[\s.,\-\u2010-\u2015\u2212]+/).filter(Boolean).sort().join(' ')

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
 * The records that may be the one of whoever asked. `known` is theirs without a doubt: the only one
 * with their contact and their whole name. Without it a person has to choose, because with the same
 * phone a name that is part of the other one may be a daughter, and two equal records may be a father
 * and his son. The same name with another phone is there too, or a second record like it would be made
 * in silence.
 */
function matchRecords(booking: Row, patients: Row[], requests: Row[]): { known: Row | null; candidates: Row[] } {
  const contact = contactOf(booking)
  const key = nameKey(booking.patient_name)
  const isSameName = (patient: Row) => nameKey(nameOf(patient)) === key

  // A daughter who asks with the email of her mother has a record without it, because the email of
  // two patients can not be the same. The request that made that record still has it, also when its
  // appointment was deleted since, which is the only way a request ends as cancelled
  const askedBefore = requests
    .filter((request) => ['confirmed', 'cancelled'].includes(request.status) && sharesContact(contactOf(request), contact))
    .map((request) => request.patient_id)
  // The link of the request is one more way to get to a record, because it was made without seeing the others
  const isReachable = (patient: Row) =>
    sharesContact(patient, contact) || [booking.patient_id, ...askedBefore].includes(idOf(patient))

  const same = patients.filter(isSameName)
  const alike = patients.filter((patient) => !isSameName(patient) && isReachable(patient) && answersTo(patient, booking.patient_name))
  const sure = same.filter(isReachable)
  return { known: sure.length === 1 ? sure[0] : null, candidates: [...same, ...alike] }
}

/** The records to choose from. None when the app knows which one it is, or when nobody is like them */
export function listPatientOptions(booking: Row, { patients, bookings, treatments }: ScheduleRows, withContact: boolean): PatientOption[] {
  const { known, candidates } = matchRecords(booking, patients, bookings)
  if (known) return []

  return candidates.map((patient) => {
    const id = idOf(patient)
    const dates = treatments
      .filter((treatment) => String(treatment.patient_id) === id && treatment.status !== 'cancelled')
      .map((treatment) => String(treatment.treatment_date))
      .sort()
    return {
      id,
      name: nameOf(patient),
      phone: (withContact && patient.phone) || null,
      email: (withContact && patient.email) || null,
      appointments: dates.length,
      last_appointment: dates.at(-1) ?? null,
    }
  })
}

/**
 * The patient of the request: the one the app knows, the one somebody chose, or a new one. Null when
 * a person still has to choose, also because the one they chose is not possible any more.
 *
 * Saves nothing: the record goes with the answer, so a request that somebody else rejected leaves no
 * patient behind.
 */
export async function findRequestPatient({ booking, clinicId, choice, now }: {
  booking: Row
  clinicId: string
  /** The record that somebody chose, null for a new one, and undefined when nobody chose */
  choice: string | null | undefined
  now: string
}): Promise<RequestPatient | null> {
  const [patients, requests] = (await Promise.all([
    listConvexDocumentsByClinic('patients', clinicId),
    listConvexDocumentsByClinic('public_bookings', clinicId),
  ])) as Row[][]
  const { known, candidates } = matchRecords(booking, patients, requests)
  const patient = choice ? candidates.find((candidate) => idOf(candidate) === choice) : known
  if (!patient && (choice || (choice === undefined && candidates.length > 0))) return null

  // Two patients of a clinic can not have the same email
  const email = normalizeEmail(booking.patient_email)
  const isEmailTaken = patients.some((other) => other !== patient && normalizeEmail(other.email) === email)
  const { missing, notes: contactNotes } = getNewContact(patient ?? {}, contactOf(booking), isEmailTaken)

  if (patient) {
    const id = idOf(patient)
    const isMissingSomething = Object.keys(missing).length > 0
    const record = isMissingSomething ? { table: 'patients' as const, id, row: { ...missing, updated_at: now } } : null
    return { id, contactNotes, record }
  }

  // The patient can correct who is coming before it is confirmed again, and that is another record
  const asked = [nameKey(booking.patient_name), booking.patient_phone ?? '', normalizeEmail(booking.patient_email)]
  const id = idFromRequest(clinicId, booking.id, 'patient', ...asked)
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
  return { id, contactNotes, record: { table: 'patients', id, row } }
}
