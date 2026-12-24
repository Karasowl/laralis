import { NextResponse } from 'next/server'
import type { ConflictDetail } from '@/lib/calendar/conflict-detection'

/** Reasons a treatment was not saved. The screen has its own words for each one */
export type TreatmentErrorCode =
  | 'ALREADY_REFUNDED'
  | 'already_saved'
  | 'appointment_conflict'
  | 'balance_changed'
  | 'balance_exceeds_price'
  | 'changed_meanwhile'
  | 'cost_per_minute_missing'
  | 'minutes_required'
  | 'paid_changed'
  | 'patient_not_found'
  | 'payment_exceeds_balance'
  | 'payment_not_allowed'
  | 'price_below_paid'
  | 'price_required'
  | 'refund_not_allowed'
  | 'same_slot_batch'
  | 'service_not_found'

/** `message` is for whoever reads the API. The screen reads `code` */
export function treatmentError(
  status: 400 | 404 | 409 | 412,
  code: TreatmentErrorCode,
  message: string,
  extra: Record<string, unknown> = {}
): NextResponse {
  return NextResponse.json(
    { error: status === 412 ? 'precondition_failed' : code, code, message, ...extra },
    { status }
  )
}

export function appointmentConflict(conflicts: ConflictDetail[]): NextResponse {
  return treatmentError(
    409,
    'appointment_conflict',
    'The selected time overlaps an existing appointment.',
    { conflicts }
  )
}
