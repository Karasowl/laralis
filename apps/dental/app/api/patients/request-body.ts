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
  const read = readPatientFields(body, { partial: options.partial })
  const origin = buildAcquisitionUpdate(body as AcquisitionFields)

  const problem =
    'problem' in read
      ? read.problem
      : origin.acquisition_type && !isAcquisitionType(origin.acquisition_type)
        ? 'acquisition_type'
        : options.patientId && origin.referred_by_patient_id === options.patientId
          ? 'referred_by_patient_id'
          : null

  if (problem !== null || 'problem' in read) {
    return { invalid: patientError(400, 'invalid_data', `Invalid value in ${problem}`, { field: problem }) }
  }
  return { update: { ...read.fields, ...origin } }
}
