import type { PatientErrorCode } from '@/app/api/patients/errors'
import { formatCurrency } from '@/lib/money'
import type { ZPatientForm } from '@/lib/zod'

type Translate = (key: string, values?: Record<string, string | number>) => string

export interface PatientErrorBody {
  code?: string
  /** The one that is not valid */
  field?: string
  /** The other patient with the same details */
  data?: { name?: string }
  /** What the patient has saved in their name */
  records?: { treatments: number; prescriptions: number }
  /** What the patient has in favor now */
  credit_cents?: number
}

const FIELD_MESSAGES: Partial<Record<keyof ZPatientForm, string>> = {
  first_name: 'patients.errors.first_name_required',
  last_name: 'patients.errors.last_name_required',
  email: 'patients.errors.email_invalid',
  birth_date: 'patients.errors.birth_date_invalid',
  first_visit_date: 'patients.errors.first_visit_date_invalid',
}

/** The field to correct and what is wrong with it, when the server points to one */
export function getPatientFieldError(body: PatientErrorBody): { field: keyof ZPatientForm; message: string } | null {
  if (body.code === 'DUPLICATE_PATIENT_EMAIL') return { field: 'email', message: 'patients.errors.duplicate_email' }
  if (body.code === 'DUPLICATE_PATIENT_NAME') return { field: 'first_name', message: 'patients.errors.duplicate_name' }

  const field = body.code === 'invalid_data' ? (body.field as keyof ZPatientForm) : undefined
  const message = field && FIELD_MESSAGES[field]
  return message ? { field, message } : null
}

/** What the person reads. `fallback` is the general message, for reasons without words of their own */
export function describePatientError(t: Translate, status: number, body: PatientErrorBody, fallback: string): string {
  if (status === 401) return t('treatments.errors.sessionEnded')
  if (status === 403) return t('permissions.denied.description')

  switch (body.code as PatientErrorCode | undefined) {
    case 'DUPLICATE_PATIENT_EMAIL':
      return t('patients.errors.duplicate_email_detail')
    case 'DUPLICATE_PATIENT_NAME':
      return t('patients.errors.duplicate_name_detail', { name: body.data?.name ?? '' })
    case 'already_saved':
      return t('patients.errors.already_saved')
    case 'changed_meanwhile':
      return t('treatments.errors.changedMeanwhile')
    case 'credit_changed':
    case 'not_enough_credit':
      return t('patients.credit.changed', { amount: formatCurrency(body.credit_cents ?? 0) })
    case 'patient_has_credit':
      return t('patients.errors.has_credit', { amount: formatCurrency(body.credit_cents ?? 0) })
    case 'patient_in_use':
      return t('patients.errors.in_use', body.records ?? { treatments: 0, prescriptions: 0 })
    case 'patient_not_found':
      return t('patients.errors.not_found')
    case 'invalid_data': {
      const fieldError = getPatientFieldError(body)
      return fieldError ? t(fieldError.message) : fallback
    }
    default:
      return fallback
  }
}
