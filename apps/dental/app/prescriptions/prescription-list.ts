import { normalizeSearchText } from '@/convex/treatmentList'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { parseLocalDate } from '@/lib/date-utils'
import { matchesPatientSearch } from '@/lib/patients/patient-lookup'
import type { Patient, Prescription, PrescriptionStatus } from '@/lib/types'

export interface PrescriptionFilterValues {
  status: string
  patientId: string
  startDate: string
  endDate: string
}

export const NO_FILTERS: PrescriptionFilterValues = { status: '', patientId: '', startDate: '', endDate: '' }

export const hasFilters = (filters: PrescriptionFilterValues) => Object.values(filters).some(Boolean)

/** A prescription with what the list shows, sorts and searches by */
export interface PrescriptionRow extends Prescription {
  patientName: string
  patientSort: string
  medicationCount: number
  searchText: string
}

export const PRESCRIPTION_STATUSES: PrescriptionStatus[] = ['active', 'dispensed', 'expired', 'cancelled']

/** A cancelled prescription stays as it was, for the record */
export const canEditPrescription = ({ status }: Pick<Prescription, 'status'>) => status !== 'cancelled'

export function personName(person: { first_name?: string | null; last_name?: string | null } | null | undefined): string {
  return [person?.first_name, person?.last_name].map((name) => name?.trim()).filter(Boolean).join(' ')
}

/** The patients to choose from, in alphabetical order */
export function toPatientOptions(patients: Patient[]) {
  return patients
    .map((patient) => ({ value: patient.id, label: personName(patient) }))
    .sort((a, b) => a.label.localeCompare(b.label, 'es'))
}

/** A day in words, or null when what is saved is not a date */
export function formatDay(value: string | null | undefined, locale: string): string | null {
  const day = value?.slice(0, 10)
  if (!isCalendarDate(day)) return null
  return new Intl.DateTimeFormat(locale === 'es' ? 'es-MX' : 'en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  }).format(parseLocalDate(day))
}

/** In the order they were written, which is not always the order they arrive in */
export function sortedMedications({ items }: Pick<Prescription, 'items'>) {
  return [...(items ?? [])].sort((a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0))
}

export function toPrescriptionRows(prescriptions: Prescription[]): PrescriptionRow[] {
  return prescriptions.map((prescription) => {
    const patientName = personName(prescription.patient)
    const items = prescription.items ?? []
    return {
      ...prescription,
      patientName,
      patientSort: normalizeSearchText(patientName),
      medicationCount: items.length,
      searchText: normalizeSearchText([
        prescription.prescription_number,
        patientName,
        prescription.diagnosis,
        ...items.map((item) => item.medication_name),
      ].filter(Boolean).join(' ')),
    }
  })
}

/** Every word has to be somewhere in the prescription, in any order. The patient is found as in their own list */
export function searchPrescriptions(rows: PrescriptionRow[], search: string): PrescriptionRow[] {
  const words = normalizeSearchText(search).split(/\s+/).filter(Boolean)
  if (words.length === 0) return rows
  return rows.filter(({ searchText, patient }) =>
    words.every((word) => searchText.includes(word)) || (patient && matchesPatientSearch(patient, search)))
}

/** While the year is being typed the browser already gives dates like 0002-12-01 */
const readFilterDate = (value: string) => (isCalendarDate(value) && value >= '1900' ? value : '')

/** What the list asks the server for */
export function toListQuery(filters: PrescriptionFilterValues): Partial<PrescriptionFilterValues> {
  const query = {
    ...filters,
    startDate: readFilterDate(filters.startDate),
    endDate: readFilterDate(filters.endDate),
  }
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ''))
}
