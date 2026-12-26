import { listConvexDocumentsByClinic, patchConvexDocumentByLegacyId } from '@/lib/convex/server'
import type { TreatmentRow } from './treatment-row'

/** Changes the rows of a table that point to a treatment, and returns them as they were */
async function release(
  table: string,
  clinicId: string,
  treatmentId: string,
  patch: TreatmentRow,
  isReleased: (row: TreatmentRow) => boolean = () => true
): Promise<TreatmentRow[]> {
  const rows = (await listConvexDocumentsByClinic(table, clinicId)) as TreatmentRow[]
  const linked = rows.filter((row) => row.treatment_id === treatmentId && isReleased(row))
  await Promise.all(linked.map((row) => patchConvexDocumentByLegacyId(table, String(row.id ?? row.legacyId), patch)))
  return linked
}

/**
 * Lets go of a treatment that was deleted. Its prescription stays without it. The online request it came
 * from ends with it: confirmed and without an appointment, it would hold the hour again with nobody seeing it.
 */
export async function releaseDeletedTreatment(clinicId: string, treatmentId: string): Promise<void> {
  await Promise.all([
    release('prescriptions', clinicId, treatmentId, { treatment_id: null }),
    release('public_bookings', clinicId, treatmentId, {
      treatment_id: null, status: 'cancelled', updated_at: new Date().toISOString(),
    }),
  ])
}

/**
 * What was paid to the lab or the specialist of a treatment counts on its day, like what the patient paid.
 * One that somebody moved to another day in the expenses stays there.
 */
export async function moveOutsidePayments(clinicId: string, treatmentId: string, before: unknown, after: unknown): Promise<void> {
  const [from, to] = [before, after].map((date) => String(date ?? '').slice(0, 10))
  if (!to || from === to) return
  const expenses = (await listConvexDocumentsByClinic('expenses', clinicId)) as TreatmentRow[]
  await Promise.all(expenses
    .filter((row) => row.related_treatment_id === treatmentId && String(row.expense_date).slice(0, 10) === from)
    .map((row) => patchConvexDocumentByLegacyId('expenses', String(row.id ?? row.legacyId), {
      expense_date: to, updated_at: new Date().toISOString(),
    })))
}

/**
 * A prescription carries the name of who received it, so it does not follow a treatment that is now of
 * somebody else. It stays with its patient, without the treatment. Returns the numbers of the ones let go.
 */
export async function releasePrescriptionsOfOthers(clinicId: string, treatmentId: string, patientId: string): Promise<string[]> {
  const released = await release('prescriptions', clinicId, treatmentId, { treatment_id: null }, (row) => row.patient_id !== patientId)
  return released.map((row) => String(row.prescription_number))
}
