import { NextResponse } from 'next/server'
import type { ConflictDetail } from '@/lib/calendar/conflict-detection'

/** Reasons a treatment was not saved. The screen has its own words for each one */
export type TreatmentErrorCode =
  | 'ALREADY_REFUNDED'
  | 'CANNOT_REFUND_CANCELLED'
  | 'already_saved'
  | 'appointment_conflict'
  | 'balance_changed'
  | 'balance_exceeds_price'
  | 'changed_meanwhile'
  | 'changed_state'
  | 'charge_permission_required'
  | 'cost_per_minute_missing'
  | 'credit_keeps_patient'
  | 'credit_used'
  | 'minutes_required'
  | 'money_answer_required'
  | 'not_enough_credit'
  | 'nothing_to_refund'
  | 'paid_changed'
  | 'paid_with_credit'
  | 'patient_not_found'
  | 'payment_exceeds_balance'
  | 'payment_not_allowed'
  | 'price_required'
  | 'refund_not_allowed'
  | 'same_slot_batch'
  | 'service_archived'
  | 'service_not_found'

/** `message` is for whoever reads the API. The screen reads `code` */
export function treatmentError(
  status: 400 | 403 | 404 | 409 | 412,
  code: TreatmentErrorCode,
  message: string,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json(
    { error: status === 412 ? 'precondition_failed' : code, code, message, ...extra },
    { status }
  )
}

export const serviceArchived = () => treatmentError(409, 'service_archived', 'This service is archived.')

export const priceRequired = () => treatmentError(
  412,
  'price_required',
  'It is done for nothing and the catalog does not give it for free. Send a price, or is_courtesy when nobody pays for it.'
)

export function appointmentConflict(conflicts: ConflictDetail[]): NextResponse {
  return treatmentError(
    409,
    'appointment_conflict',
    'The selected time overlaps an existing appointment.',
    { conflicts }
  )
}
