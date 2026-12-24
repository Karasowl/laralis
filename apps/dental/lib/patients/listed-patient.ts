import { emptyPatientForm } from '@/app/patients/patient-form-values'

type Row = Record<string, unknown>
type WholePatient = Row & { campaign?: Row | null; platform?: Row | null }

/** What the form edits is also what the list shows, looks for and filters by. A new field of the form comes by itself */
const FIELDS = ['id', ...Object.keys(emptyPatientForm('')), 'referred_by']

const pick = (row: Row, fields: string[]): Row =>
  Object.fromEntries(fields.filter((field) => field in row).map((field) => [field, row[field]]))

/**
 * A patient of the Patients screen. The whole record of the source and of the campaign came again in
 * every row, and it was half of what a phone had to download before seeing anybody.
 */
export function toListedPatient(patient: WholePatient): Row {
  return {
    ...pick(patient, FIELDS),
    campaign: patient.campaign && pick(patient.campaign, ['id', 'name']),
    platform: patient.platform && pick(patient.platform, ['id', 'name', 'display_name']),
  }
}
