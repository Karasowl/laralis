import type { NextResponse } from 'next/server'
import { buildAcquisitionUpdate, isAcquisitionType, type AcquisitionFields } from '@/lib/patients/acquisition'
import { readPatientFields, type PatientFields } from '@/lib/patients/patient-fields'
import { patientError } from './errors'

export type PatientUpdate = PatientFields & AcquisitionFields

/** What a request writes on a patient, or the reply that says which field is not valid */
export function readPatientBody(
  body: Record<string, unknown>,
  options: { partial?: boolean; patientId?: string } = {}
): { update: PatientUpdate } | { invalid: NextResponse } {
  const invalid = (field: string) => ({
    invalid: patientError(400, 'invalid_data', `Invalid value in ${field}`, { field }),
  })

  const read = readPatientFields(body, { partial: options.partial })
  if ('problem' in read) return invalid(read.problem)

  const origin = buildAcquisitionUpdate(body as AcquisitionFields)
  if (origin.acquisition_type && !isAcquisitionType(origin.acquisition_type)) return invalid('acquisition_type')
  if (options.patientId && origin.referred_by_patient_id === options.patientId) return invalid('referred_by_patient_id')

  return { update: { ...read.fields, ...origin } }
}
