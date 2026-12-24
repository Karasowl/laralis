import { NextResponse } from 'next/server'
import type { DuplicateCode } from '@/lib/patients/patient-lookup'

/** Reasons a patient was not saved or deleted. The screen has its own words for each one */
export type PatientErrorCode =
  | DuplicateCode
  | 'already_saved'
  | 'changed_meanwhile'
  | 'credit_changed'
  | 'invalid_data'
  | 'not_enough_credit'
  | 'patient_has_credit'
  | 'patient_in_use'
  | 'patient_not_found'

/** `message` is for whoever reads the API. The screen reads `code` */
export function patientError(
  status: 400 | 404 | 409,
  code: PatientErrorCode,
  message: string,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json({ error: code, code, message, ...extra }, { status })
}

export function invalidPatientField(field: string): NextResponse {
  return patientError(400, 'invalid_data', `Invalid value in ${field}`, { field })
}

export function patientNotFound(): NextResponse {
  return patientError(404, 'patient_not_found', 'Patient not found')
}

export function duplicatePatient(
  code: DuplicateCode,
  patient: { first_name?: string | null; last_name?: string | null; email?: string | null }
): NextResponse {
  const name = `${patient.first_name ?? ''} ${patient.last_name ?? ''}`.trim()
  return patientError(409, code, 'Another patient of this clinic has the same details.', {
    data: { name, email: patient.email ?? '' },
  })
}
