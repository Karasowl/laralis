import { normalizeSearchText } from '@/convex/treatmentList'
import { normalizeEmail } from './contact-match'
import { LOCAL_DIGITS } from './phone-numbers'

interface PatientRow {
  id?: unknown
  first_name?: string | null
  last_name?: string | null
  email?: string | null
  phone?: string | null
}

const digits = (value: unknown) => String(value ?? '').replace(/\D/g, '')

const fullName = (patient: PatientRow) =>
  `${patient.first_name ?? ''} ${patient.last_name ?? ''}`.replace(/\s+/g, ' ').trim()

/** Every word has to be somewhere in the name or the email. A number also looks in the phone */
export function matchesPatientSearch(patient: PatientRow, search: string | null | undefined): boolean {
  const wanted = normalizeSearchText(search)
  if (!wanted) return true

  const text = normalizeSearchText(`${fullName(patient)} ${patient.email ?? ''}`)
  if (wanted.split(/\s+/).every((word) => text.includes(word))) return true

  // Copied from WhatsApp or from a call it has the code of the country, and the record may not
  const phone = digits(wanted).slice(-LOCAL_DIGITS)
  const isPhone = /^[\d\s()+.\-\u2010-\u2015\u2212]+$/.test(wanted)
  return isPhone && phone.length >= 3 && digits(patient.phone).includes(phone)
}

export type DuplicateCode = 'DUPLICATE_PATIENT_EMAIL' | 'DUPLICATE_PATIENT_NAME'

/** Another patient of the clinic with the same email or the same full name */
export function findDuplicatePatient<T extends PatientRow>(
  patients: T[],
  candidate: Pick<PatientRow, 'first_name' | 'last_name' | 'email'>,
  excludeId?: string
): { code: DuplicateCode; patient: T } | null {
  const others = patients.filter((patient) => String(patient.id) !== excludeId)

  const email = normalizeEmail(candidate.email)
  const sameEmail = email ? others.find((patient) => normalizeEmail(patient.email) === email) : undefined
  if (sameEmail) return { code: 'DUPLICATE_PATIENT_EMAIL', patient: sameEmail }

  const name = fullName(candidate).toLowerCase()
  const sameName = name ? others.find((patient) => fullName(patient).toLowerCase() === name) : undefined
  return sameName ? { code: 'DUPLICATE_PATIENT_NAME', patient: sameName } : null
}
