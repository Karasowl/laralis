import { normalizeSearchText } from '@/convex/treatmentList'
import { listConvexTable } from '@/lib/convex/server'
import { withoutMetadata, type Row } from '../prescriptions/prescription-rules'

/** The shared catalogue (no clinic) plus what this clinic added. What other clinics added stays out */
export async function listClinicMedications(clinicId: string): Promise<Row[]> {
  const rows = (await listConvexTable('medications', 10000)) as Row[]
  return rows.filter((row) => row.clinic_id == null || String(row.clinic_id) === clinicId).map(withoutMetadata)
}

/** Every word has to be somewhere in the names, the brand or the strength. Accents do not count */
export function matchesMedicationSearch(medication: Row, search: string | null): boolean {
  const { name, generic_name, brand_name, strength } = medication
  const text = normalizeSearchText([name, generic_name, brand_name, strength].filter(Boolean).join(' '))
  return normalizeSearchText(search).split(/\s+/).every((word) => text.includes(word))
}
