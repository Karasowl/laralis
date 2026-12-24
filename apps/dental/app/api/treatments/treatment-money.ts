import type { TreatmentMoney } from '@/lib/calc/treatment-money'
import { deriveTreatmentPaymentState, getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { getPaidCents, type TreatmentRow } from './treatment-row'

export const readMoney = (treatment: TreatmentRow): TreatmentMoney => ({
  status: String(treatment.status),
  priceCents: Math.round(Number(treatment.price_cents ?? 0)),
  paidCents: Math.round(getPaidCents(treatment)),
  creditUsedCents: Number(treatment.credit_used_cents ?? 0),
  creditLeftCents: Number(treatment.credit_left_cents ?? 0),
})

/** What a refusal says of the money of now, so the screen can show it and ask again */
export const moneyOfNow = (treatment: TreatmentRow) => ({
  price_cents: Number(treatment.price_cents ?? 0),
  balance_cents: getTreatmentOutstandingBalanceCents(treatment),
})

/** The money of a treatment as it is stored. What it moved with the credit stays out while it is nothing */
export function toMoneyFields(money: TreatmentMoney, stored: TreatmentRow): TreatmentRow {
  const { status, priceCents, paidCents, creditUsedCents, creditLeftCents } = money
  const { pendingBalanceCents, isPaid } = deriveTreatmentPaymentState({
    pendingBalanceCents: priceCents - paidCents,
    status,
  })
  return {
    amount_paid_cents: paidCents,
    pending_balance_cents: pendingBalanceCents,
    is_paid: isPaid,
    ...((creditUsedCents > 0 || stored.credit_used_cents != null) && { credit_used_cents: creditUsedCents || null }),
    ...((creditLeftCents > 0 || stored.credit_left_cents != null) && { credit_left_cents: creditLeftCents || null }),
  }
}

/** Its price and what was paid stay as they were. The reports leave out what is refunded */
export const toRefundFields = (reason: string, at: string): TreatmentRow => ({
  is_refunded: true,
  refunded_at: at,
  refund_reason: reason,
  google_event_id: null,
})

const MAX_TRIES = 5

/** Somebody else may change the treatment at that same moment. Then it is worked out again with what it says now */
export async function withLatest<T>(attempt: () => Promise<T | null>): Promise<T> {
  for (let tries = 0; tries < MAX_TRIES; tries += 1) {
    const result = await attempt()
    if (result) return result
  }
  throw new Error('The treatment kept changing while it was being saved')
}
