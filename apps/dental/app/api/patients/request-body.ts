import type { NextResponse } from 'next/server'
import { buildAcquisitionUpdate, isAcquisitionType, type AcquisitionFields } from '@/lib/patients/acquisition'
import { isOfAnotherClinic } from '@/lib/patients/foreign-row'
import { readPatientFields, type PatientFields } from '@/lib/patients/patient-fields'
import type { DuplicatePatient } from '@/lib/patients/patient-lookup'
import { forbiddenIfMissingPermission } from '@/lib/permissions'
import { duplicatePatient, invalidPatientField } from './errors'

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
  source_id: 'patient_sources',
} as const

/** The reply when the campaign, the platform, the source or the patient that referred this one is of another clinic */
export async function refuseForeignOrigin(update: PatientUpdate, clinicId: string): Promise<NextResponse | null> {
  const fields = Object.keys(ORIGIN_TABLES) as (keyof typeof ORIGIN_TABLES)[]
  const foreign = await Promise.all(fields.map((field) => isOfAnotherClinic(ORIGIN_TABLES[field], update[field], clinicId)))
  const field = fields.find((_, index) => foreign[index])
  return field ? invalidPatientField(field) : null
}

/** The reply when somebody else has that email, or that name and nobody said that it is another person */
export async function refuseDuplicate(
  duplicate: DuplicatePatient | null,
  userId: string,
  clinicId: string
): Promise<NextResponse | null> {
  if (!duplicate) return null
  const cannotSee = await forbiddenIfMissingPermission(userId, clinicId, 'patients.view')
  return duplicatePatient(duplicate, !cannotSee)
}
