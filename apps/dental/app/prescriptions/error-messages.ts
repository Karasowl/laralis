import type { PrescriptionErrorCode } from '@/app/api/prescriptions/errors'

type Translate = (key: string) => string

/** The words for each reason the server gives when it does not save */
const MESSAGE_KEYS: Record<PrescriptionErrorCode, string> = {
  already_saved: 'prescriptions.errors.already_saved',
  changed_meanwhile: 'prescriptions.errors.changed_meanwhile',
  invalid_data: 'prescriptions.errors.invalid_data',
  items_required: 'prescriptions.errors.items_required',
  patient_not_found: 'prescriptions.errors.patient_not_found',
  prescription_closed: 'prescriptions.errors.prescription_closed',
  prescription_not_found: 'prescriptions.errors.prescription_not_found',
  treatment_not_found: 'prescriptions.errors.treatment_not_found',
  valid_until_before_date: 'prescriptions.errors.valid_until_before_date',
}

/** What the person reads. `fallback` is the general message, for reasons without words of their own */
export function describePrescriptionError(
  t: Translate,
  status: number,
  body: { code?: string } | null,
  fallback: string
): string {
  if (status === 401) return t('treatments.errors.sessionEnded')
  if (status === 403) return t('permissions.denied.description')

  const key = MESSAGE_KEYS[body?.code as PrescriptionErrorCode]
  return key ? t(key) : fallback
}
