/**
 * Finds the patient a booking request belongs to. People type the same email, phone or name
 * in many ways, so both sides are compared without case, accents, spaces or country code.
 */

export interface PatientContact {
  name: string
  email?: string | null
  phone?: string | null
}

interface PatientRecord {
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  phone?: string | null
}

const LOCAL_PHONE_DIGITS = 10

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase()
}

/** Digits only, without the country code: "+52 722 123 4567" and "722 123 4567" are the same line */
function normalizePhone(phone: string | null | undefined): string {
  return (phone ?? '').replace(/\D/g, '').slice(-LOCAL_PHONE_DIGITS)
}

function nameWords(...names: Array<string | null | undefined>): string[] {
  return names.join(' ').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().split(/\s+/).filter(Boolean)
}

/**
 * The patient with that email or phone who also answers to that first name. A family shares a
 * phone: without the name, the appointment of a son would end up in the record of his mother.
 */
export function findPatientByContact<T extends PatientRecord>(patients: T[], contact: PatientContact): T | null {
  const email = normalizeEmail(contact.email)
  const phone = normalizePhone(contact.phone)
  const [firstName] = nameWords(contact.name)

  return patients.find((patient) =>
    ((email && normalizeEmail(patient.email) === email) || (phone && normalizePhone(patient.phone) === phone)) &&
    nameWords(patient.first_name, patient.last_name).includes(firstName)
  ) ?? null
}
