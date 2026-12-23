/**
 * Finds the patient a booking request belongs to. People type the same email or phone
 * in many ways, so both sides are compared without case, spaces or country code.
 */

export interface PatientContact {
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

/** Email decides when there is one, the phone otherwise */
export function findPatientByContact<T extends PatientContact>(
  patients: T[],
  contact: PatientContact
): T | null {
  const email = normalizeEmail(contact.email)
  if (email) return patients.find((patient) => normalizeEmail(patient.email) === email) ?? null

  const phone = normalizePhone(contact.phone)
  if (!phone) return null
  return patients.find((patient) => normalizePhone(patient.phone) === phone) ?? null
}
