import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import type { TreatmentChanges } from './treatment-form-values'

/** What the person has to decide before a change of a treatment is saved, from the menu or from the form */
export type ChangeQuestion = 'charge'

/** A change that waits for that answer */
export interface PendingChange {
  /** As it is saved now */
  treatment: Treatment
  changes: TreatmentChanges
  question: ChangeQuestion
}

/** With what the answer says of its money. One that is not in the list anymore has no other way to know it */
export const withMoneyOfNow = (treatment: Treatment, { priceCents, balanceCents }: NonNullable<SaveResult['current']>) => ({
  ...treatment,
  price_cents: priceCents,
  pending_balance_cents: balanceCents,
  amount_paid_cents: priceCents - balanceCents,
})

/** The treatment as it would be once it is saved, which is what the window talks about */
export function withChanges(saved: Treatment, changes: TreatmentChanges): Treatment {
  const priceCents = changes.price_cents ?? saved.price_cents
  const paidCents = saved.price_cents - getTreatmentOutstandingBalanceCents(saved)
  const balanceCents = changes.pending_balance_cents ?? Math.max(0, priceCents - paidCents)
  return {
    ...saved,
    status: changes.status ?? saved.status,
    price_cents: priceCents,
    pending_balance_cents: balanceCents,
    amount_paid_cents: priceCents - balanceCents,
  }
}

/** Nothing when it can be saved as it is */
export function findQuestion(
  saved: Treatment,
  changes: TreatmentChanges,
  { canCharge }: { canCharge: boolean }
): ChangeQuestion | undefined {
  const isCompleting = changes.status === 'completed' && saved.status !== 'completed'
  const owesMoney = getTreatmentOutstandingBalanceCents(withChanges(saved, changes)) > 0
  return isCompleting && canCharge && owesMoney ? 'charge' : undefined
}

/** Whether a change charges what was owed at the same time that it completes the treatment */
export function isCompletedAndCharged({ status, pending_balance_cents: owes, expected_money }: TreatmentChanges): boolean {
  return status === 'completed' && owes !== undefined && owes < (expected_money?.[0]?.balance_cents ?? 0)
}
