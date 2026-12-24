import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { formatCurrency } from '@/lib/money'

type Translate = (key: string, values?: Record<string, string | number>) => string

type ErrorCode = TreatmentErrorCode | 'CANNOT_REFUND_CANCELLED'

/** The words for each reason the server gives when it does not save */
const MESSAGE_KEYS: Record<ErrorCode, string> = {
  ALREADY_REFUNDED: 'treatments.refund.alreadyRefunded',
  CANNOT_REFUND_CANCELLED: 'treatments.refund.cannotRefundCancelled',
  already_saved: 'treatments.errors.alreadySaved',
  appointment_conflict: 'treatments.errors.appointmentConflict',
  balance_changed: 'treatments.errors.balanceChanged',
  balance_exceeds_price: 'treatments.errors.balanceExceedsPrice',
  changed_meanwhile: 'treatments.errors.changedMeanwhile',
  cost_per_minute_missing: 'treatments.errors.costPerMinuteMissing',
  minutes_required: 'treatments.errors.minutesInvalid',
  paid_changed: 'treatments.errors.paidChanged',
  patient_not_found: 'treatments.errors.patientNotFound',
  payment_exceeds_balance: 'treatments.payment.amountExceedsBalance',
  payment_not_allowed: 'treatments.errors.paymentNotAllowed',
  price_below_paid: 'treatments.errors.priceBelowPaid',
  price_required: 'treatments.errors.completedRequiresPrice',
  refund_not_allowed: 'treatments.errors.refundNotAllowed',
  same_slot_batch: 'treatments.errors.sameSlotBatch',
  service_not_found: 'treatments.errors.serviceNotFound',
}

/** Missing clinic setup, which has its own screens to fix it */
export function isMissingSetup(code: TreatmentErrorCode | undefined): boolean {
  return code === 'cost_per_minute_missing'
}

interface ErrorBody {
  code?: string
  balance_cents?: number
  price_cents?: number
  conflicts?: Array<{ startTime?: string; patientName?: string }>
}

/** What the person reads. `fallback` is the general message, for reasons without words of their own */
export function describeTreatmentError(t: Translate, status: number, body: ErrorBody, fallback: string): string {
  if (status === 401) return t('treatments.errors.sessionEnded')
  if (status === 403) return t('permissions.denied.description')

  const code = body.code as ErrorCode | undefined
  if (!code || !(code in MESSAGE_KEYS)) return fallback

  const { price_cents: priceCents = 0, balance_cents: owedCents = 0 } = body
  if (code === 'balance_changed') return t(MESSAGE_KEYS[code], { amount: formatCurrency(owedCents) })
  if (code === 'paid_changed') return t(MESSAGE_KEYS[code], { amount: formatCurrency(priceCents - owedCents) })

  const conflict = body.conflicts?.[0]
  if (code === 'appointment_conflict' && conflict?.startTime) {
    return t(MESSAGE_KEYS[code], {
      time: conflict.startTime.slice(0, 5),
      patient: conflict.patientName || t('treatments.errors.anotherPatient'),
    })
  }
  return code === 'appointment_conflict' ? t('settings.calendar.conflictWarning') : t(MESSAGE_KEYS[code])
}
