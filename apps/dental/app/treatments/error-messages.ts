import type { TreatmentErrorCode } from '@/app/api/treatments/errors'
import { formatCurrency } from '@/lib/money'

type Translate = (key: string, values?: Record<string, string | number>) => string

/** The words for each reason the server gives when it does not save */
const MESSAGE_KEYS: Record<TreatmentErrorCode, string> = {
  ALREADY_REFUNDED: 'treatments.refund.alreadyRefunded',
  CANNOT_REFUND_CANCELLED: 'treatments.refund.cannotRefundCancelled',
  already_saved: 'treatments.errors.alreadySaved',
  appointment_conflict: 'treatments.errors.appointmentConflict',
  balance_changed: 'treatments.errors.balanceChanged',
  balance_exceeds_price: 'treatments.errors.balanceExceedsPrice',
  changed_meanwhile: 'treatments.errors.changedMeanwhile',
  changed_state: 'treatments.errors.changedState',
  charge_permission_required: 'treatments.errors.chargePermissionRequired',
  cost_per_minute_missing: 'treatments.errors.costPerMinuteMissing',
  credit_keeps_patient: 'treatments.errors.creditKeepsPatient',
  credit_used: 'treatments.errors.creditUsed',
  minutes_required: 'treatments.errors.minutesInvalid',
  money_answer_required: 'treatments.errors.moneyAnswerRequired',
  not_enough_credit: 'treatments.errors.notEnoughCredit',
  nothing_to_refund: 'treatments.errors.nothingToRefund',
  paid_changed: 'treatments.errors.paidChanged',
  paid_with_credit: 'treatments.errors.paidWithCredit',
  patient_not_found: 'treatments.errors.patientNotFound',
  payment_exceeds_balance: 'treatments.payment.amountExceedsBalance',
  payment_not_allowed: 'treatments.errors.paymentNotAllowed',
  price_required: 'treatments.errors.completedRequiresPrice',
  refund_not_allowed: 'treatments.errors.refundNotAllowed',
  same_slot_batch: 'treatments.errors.sameSlotBatch',
  service_archived: 'treatments.errors.serviceArchived',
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
  paid_cents?: number
  credit_cents?: number
  conflicts?: Array<{ startTime?: string; patientName?: string }>
}

/** What the person reads. `fallback` is the general message, for reasons without words of their own */
export function describeTreatmentError(t: Translate, status: number, body: ErrorBody, fallback: string): string {
  if (status === 401) return t('treatments.errors.sessionEnded')
  const code = body.code as TreatmentErrorCode | undefined
  if (status === 403 && code !== 'charge_permission_required') return t('permissions.denied.description')

  if (!code || !(code in MESSAGE_KEYS)) return fallback

  const { price_cents: priceCents = 0, balance_cents: owedCents = 0 } = body
  if (code === 'balance_changed') return t(MESSAGE_KEYS[code], { amount: formatCurrency(owedCents) })
  if (code === 'paid_changed') return t(MESSAGE_KEYS[code], { amount: formatCurrency(priceCents - owedCents) })
  if (code === 'money_answer_required') return t(MESSAGE_KEYS[code], { amount: formatCurrency(body.paid_cents ?? 0) })
  if (code === 'not_enough_credit') return t(MESSAGE_KEYS[code], { amount: formatCurrency(body.credit_cents ?? 0) })

  const conflict = body.conflicts?.[0]
  if (code === 'appointment_conflict' && conflict?.startTime) {
    return t(MESSAGE_KEYS[code], {
      time: conflict.startTime.slice(0, 5),
      patient: conflict.patientName || t('treatments.errors.anotherPatient'),
    })
  }
  return code === 'appointment_conflict' ? t('settings.calendar.conflictWarning') : t(MESSAGE_KEYS[code])
}
