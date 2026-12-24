import type { NextResponse } from 'next/server'
import { buildAcquisitionUpdate, isAcquisitionType, type AcquisitionFields } from '@/lib/patients/acquisition'
import { readPatientFields, type PatientFields } from '@/lib/patients/patient-fields'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'
import { invalidPatientField } from './errors'

export type PatientUpdate = PatientFields & AcquisitionFields

/** What a request writes on a patient, or the reply that says which field is not valid */
export function readPatientBody(
  body: Record<string, unknown>,
  options: { partial?: boolean; patientId?: string } = {}
): { update: PatientUpdate } | { invalid: NextResponse } {
  const invalid = (field: string) => ({ invalid: invalidPatientField(field) })

  const read = readPatientFields(body, { partial: options.partial })
  if ('problem' in read) return invalid(read.problem)

  const origin = buildAcquisitionUpdate(body as AcquisitionFields)
  if (origin.acquisition_type && !isAcquisitionType(origin.acquisition_type)) return invalid('acquisition_type')
  if (options.patientId && origin.referred_by_patient_id === options.patientId) return invalid('referred_by_patient_id')

  return { update: { ...read.fields, ...origin } }
}

const ORIGIN_TABLES = {
  campaign_id: 'marketing_campaigns',
  referred_by_patient_id: 'patients',
  platform_id: 'categories',
} as const

/**
 * The reply when the campaign, the platform or the patient that referred this one belongs to
 * another clinic. One that was deleted does not stop the rest of the form from being saved.
 */
export async function refuseForeignOrigin(update: PatientUpdate, clinicId: string): Promise<NextResponse | null> {
  const fields = Object.keys(ORIGIN_TABLES) as (keyof typeof ORIGIN_TABLES)[]
  const foreign = await Promise.all(fields.map(async (field) => {
    const id = update[field]
    if (!id) return false
    const row = await getConvexDocumentByLegacyId(ORIGIN_TABLES[field], id) as { clinic_id?: string | null } | null
    // The platforms that come with the app belong to no clinic
    return Boolean(row?.clinic_id) && row?.clinic_id !== clinicId
  }))
  const field = fields.find((_, index) => foreign[index])
  return field ? invalidPatientField(field) : null
}
