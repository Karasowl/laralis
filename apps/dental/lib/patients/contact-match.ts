/**
 * Finds the patient a booking request belongs to. People type the same email, phone or name
 * in many ways, so both sides are compared without case, accents, spaces or country code.
 */

import { normalizeSearchText } from '@/convex/treatmentList'
import { LOCAL_DIGITS, readPhones } from './phone-numbers'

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

export function normalizeEmail(email: string | null | undefined): string {
  return (email ?? '').trim().toLowerCase()
}

/** Without the country code: "+52 722 123 4567" and "722 123 4567" are the same line */
const phoneLines = (phone: string | null | undefined): string[] =>
  readPhones(phone).map(({ digits }) => digits.slice(-LOCAL_DIGITS))

/** Whether they have an email or a phone in common */
export function sharesContact(one: Pick<PatientRecord, 'email' | 'phone'>, other: Pick<PatientRecord, 'email' | 'phone'>): boolean {
  const email = normalizeEmail(one.email)
  if (email && normalizeEmail(other.email) === email) return true
  const lines = phoneLines(one.phone)
  return phoneLines(other.phone).some((line) => lines.includes(line))
}

/** The apostrophe of an iPhone is another one, and García-Núñez is also written García Núñez */
function nameWords(...names: Array<string | null | undefined>): string[] {
  return normalizeSearchText(names.join(' ')).split(/[\s.,\-\u2010-\u2015\u2212]+/).filter(Boolean)
}

/** Each word counts once: López López is not inside Ruiz López */
function areAllIn(words: string[], others: string[]): boolean {
  const left = [...others]
  return words.every((word) => {
    const place = left.indexOf(word)
    if (place >= 0) left.splice(place, 1)
    return place >= 0
  })
}

/**
 * Whether that name is the one of the patient, maybe with fewer words: "Ana López" is Ana López
 * Ruiz, and Ana Martínez López is not. A last name alone says nobody in the family.
 */
export function answersTo(patient: PatientRecord, name: string): boolean {
  const asked = nameWords(name)
  const known = nameWords(patient.first_name, patient.last_name)
  const [shorter, longer] = asked.length < known.length ? [asked, known] : [known, asked]
  return areAllIn(shorter, longer) &&
    nameWords(patient.first_name).some((word) => asked.includes(word))
}

/**
 * What they left that the record does not have. It can fill in an empty field. It does not replace
 * another one, because anybody can write it on the public page: it goes to the notes, in sight.
 */
export function getNewContact(patient: PatientRecord, contact: PatientContact, isEmailTaken: boolean) {
  const missing: Pick<PatientRecord, 'email' | 'phone'> = {}
  const notes: string[] = []

  const lines = phoneLines(patient.phone)
  if (contact.phone && !phoneLines(contact.phone).some((line) => lines.includes(line))) {
    if (patient.phone) notes.push(`Tel. ${contact.phone}`)
    else missing.phone = contact.phone
  }
  if (contact.email && normalizeEmail(contact.email) !== normalizeEmail(patient.email)) {
    if (patient.email || isEmailTaken) notes.push(contact.email)
    else missing.email = contact.email
  }
  return { missing, notes }
}

/** The one who answers to that name. When it could be more than one, it is nobody */
export function findPatientByName<T extends PatientRecord>(patients: T[], name: string): T | null {
  const candidates = patients.filter((patient) => answersTo(patient, name))
  const wordCount = nameWords(name).length
  const sameName = candidates.find((patient) => nameWords(patient.first_name, patient.last_name).length === wordCount)
  return sameName ?? (candidates.length === 1 ? candidates[0] : null)
}

/**
 * The patient with that email or phone who also answers to that name. A family shares a phone:
 * without the name, the appointment of a daughter would end up in the record of her mother, and
 * what she owes too.
 */
export function findPatientByContact<T extends PatientRecord>(patients: T[], contact: PatientContact): T | null {
  return findPatientByName(patients.filter((patient) => sharesContact(patient, contact)), contact.name)
}
