import { NextResponse } from 'next/server'
import { fullName, type DuplicateCode, type DuplicatePatient } from '@/lib/patients/patient-lookup'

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

/** Somebody who already has the name. The phone tells whether it is the one who comes now */
export interface SameNamePatient {
  name: string
  phone: string
}

/**
 * An email that is taken has to be changed. A name can be shared: the same request is saved once it
 * comes with `allow_same_name`. The phones only go to who may see the patients, and so does the name
 * behind an email: whoever types a name already knows it, and whoever types an email may not.
 */
export function duplicatePatient({ code, patients }: DuplicatePatient, canSeePatients: boolean): NextResponse {
  const name = fullName(patients[0])
  const sameName: SameNamePatient[] = patients.map((patient) => ({
    name: fullName(patient),
    phone: (canSeePatients && patient.phone) || '',
  }))
  return patientError(409, code, 'Another patient of this clinic has the same details.', {
    data: code === 'DUPLICATE_PATIENT_NAME'
      ? { name, same_name: sameName }
      : { name: canSeePatients ? name : '', email: patients[0].email },
  })
}
