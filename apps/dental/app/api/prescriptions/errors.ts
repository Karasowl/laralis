import { NextResponse } from 'next/server'

/** Reasons a prescription was not saved. The screen has its own words for each one */
export type PrescriptionErrorCode =
  | 'already_saved'
  | 'changed_meanwhile'
  | 'invalid_data'
  | 'items_required'
  | 'patient_not_found'
  | 'prescription_closed'
  | 'prescription_not_found'
  | 'treatment_not_found'
  | 'valid_until_before_date'

/** `message` is for whoever reads the API. The screen reads `code` */
export function prescriptionError(
  status: 400 | 404 | 409,
  code: PrescriptionErrorCode,
  message: string,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json({ error: code, code, message, ...extra }, { status })
}

export function prescriptionNotFound(): NextResponse {
  return prescriptionError(404, 'prescription_not_found', 'Prescription not found')
}

export function prescriptionClosed(): NextResponse {
  return prescriptionError(409, 'prescription_closed', 'A cancelled prescription cannot be edited')
}
