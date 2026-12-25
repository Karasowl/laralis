import { matchesFilters, shownStatus } from '@/app/api/prescriptions/prescription-rules'
import { normalizeSearchText } from '@/convex/treatmentList'
import { isCalendarDate } from '@/lib/calendar/clinic-time'
import { parseLocalDate } from '@/lib/date-utils'
import { matchesPatientSearch } from '@/lib/patients/patient-lookup'
import { personName } from '@/lib/patients/patient-options'
import type { Prescription, PrescriptionItem, PrescriptionStatus } from '@/lib/types'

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
  shownStatus: PrescriptionStatus
  searchText: string
}

/** The ones to look for. Nothing marks a prescription as dispensed */
export const PRESCRIPTION_STATUSES: PrescriptionStatus[] = ['active', 'expired', 'cancelled']

/** A cancelled prescription stays as it was, for the record */
export const canEditPrescription = ({ status }: Pick<Prescription, 'status'>) => status !== 'cancelled'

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

type MedicationTexts = Omit<PrescriptionItem, 'id' | 'prescription_id' | 'sort_order'>

/** One medication in a line, with everything that is written about it */
export const describeMedication = (item: MedicationTexts): string => [
  [item.medication_name, item.medication_strength, item.medication_form].filter(Boolean).join(' '),
  item.dosage, item.frequency, item.duration, item.quantity, item.instructions,
].filter(Boolean).join(', ')

export function toPrescriptionRows(prescriptions: Prescription[]): PrescriptionRow[] {
  return prescriptions.map((prescription) => {
    const patientName = personName(prescription.patient)
    const items = prescription.items ?? []
    return {
      ...prescription,
      patientName,
      patientSort: normalizeSearchText(patientName),
      medicationCount: items.length,
      shownStatus: shownStatus(prescription),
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
const readFilterDate = (value: string) => (isCalendarDate(value) ? value : '')

/** What the list asks the server for */
export function toListQuery(filters: PrescriptionFilterValues): Partial<PrescriptionFilterValues> {
  const query = {
    ...filters,
    startDate: readFilterDate(filters.startDate),
    endDate: readFilterDate(filters.endDate),
  }
  return Object.fromEntries(Object.entries(query).filter(([, value]) => value !== ''))
}

/** Whether the list shows it with what is chosen on screen */
export const isInList = (prescription: Prescription, filters: PrescriptionFilterValues, search: string): boolean =>
  matchesFilters(prescription, toListQuery(filters)) && searchPrescriptions(toPrescriptionRows([prescription]), search).length > 0
