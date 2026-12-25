import type { NextResponse } from 'next/server'
import { shouldReturnConvexData, shouldUseConvexOnlyWritePath } from '@/lib/data-backend'
import { isOfAnotherClinic } from '@/lib/patients/foreign-row'
import * as convexStore from './convex-store'
import { prescriptionError } from './errors'
import type { Row } from './prescription-rules'
import type { PrescriptionItemFields } from './request-body'
import * as supabaseStore from './supabase-store'

type PrescriptionStore = typeof convexStore

export const readStore = (): PrescriptionStore =>
  shouldReturnConvexData('prescriptions') ? convexStore : supabaseStore

export const writeStore = (): PrescriptionStore =>
  shouldUseConvexOnlyWritePath('prescriptions') ? convexStore : supabaseStore

/** The patient has to be of the clinic, and the treatment of that patient */
export async function findPatientOf(
  prescription: { patient_id?: string | null; treatment_id?: string | null },
  clinicId: string,
  store: PrescriptionStore
): Promise<{ patient: Row } | { invalid: NextResponse }> {
  const { patient_id: patientId, treatment_id: treatmentId } = prescription
  const [patient, treatment] = await Promise.all([
    patientId ? store.findClinicRow('patients', patientId, clinicId) : null,
    treatmentId ? store.findClinicRow('treatments', treatmentId, clinicId) : null,
  ])

  if (!patient) return { invalid: prescriptionError(404, 'patient_not_found', 'Patient not found') }
  if (treatmentId && String(treatment?.patient_id) !== patientId) {
    return { invalid: prescriptionError(404, 'treatment_not_found', 'Treatment not found for this patient') }
  }
  return { patient }
}

/** The reply when a medicine comes from the catalogue of another clinic */
export async function refuseForeignMedicine(
  items: PrescriptionItemFields[] | undefined,
  clinicId: string
): Promise<NextResponse | null> {
  if (!items || !shouldUseConvexOnlyWritePath('prescriptions')) return null
  const ids = Array.from(new Set(items.map((item) => item.medication_id)))
  const foreign = await Promise.all(ids.map((id) => isOfAnotherClinic('medications', id, clinicId)))
  const field = 'items.medication_id'
  return foreign.includes(true) ? prescriptionError(400, 'invalid_data', `Invalid value in ${field}`, { field }) : null
}
