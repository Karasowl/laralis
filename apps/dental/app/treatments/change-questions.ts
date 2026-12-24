import { readMoney } from '@/app/api/treatments/treatment-money'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { planMoneyChange } from '@/lib/calc/treatment-money'
import { formatCurrency } from '@/lib/money'
import type { TreatmentChanges } from './treatment-form-values'

type Translate = (key: string, values?: Record<string, string | number>) => string

/** What the person has to decide before a change of a treatment is saved, from the menu or from the form */
export type ChangeQuestion =
  /** It is done and something is owed: charge it now, or later */
  | 'charge'
  /** What happened with the money that was paid and has no place in the treatment anymore */
  | 'money'
  /** What it left in favor of the patient was already used. It opens again owing everything, or not at all */
  | 'credit_used'

export interface Change {
  /** As it is saved now */
  treatment: Treatment
  changes: TreatmentChanges
}

/** A change that waits for that answer */
export interface PendingChange extends Change {
  question: ChangeQuestion
  /** What the server says of the credit, when that is the question */
  credit?: SaveResult['credit']
}

/** With what the answer says of its money. One that is not in the list anymore has no other way to know it */
export const withMoneyOfNow = (treatment: Treatment, { priceCents, balanceCents }: NonNullable<SaveResult['current']>) => ({
  ...treatment,
  price_cents: priceCents,
  pending_balance_cents: balanceCents,
  amount_paid_cents: priceCents - balanceCents,
})

/** What the change does with its money, worked out as the server does */
export const planChange = ({ treatment, changes }: Change) => planMoneyChange(readMoney(treatment), {
  status: changes.status,
  priceCents: changes.price_cents,
  balanceCents: changes.pending_balance_cents,
  answer: changes.money_answer,
  creditCents: changes.credit_cents,
  withoutCredit: changes.without_credit,
})

/** The treatment as it would be once it is saved, which is what the window that charges talks about */
export function withChanges(change: Change): Treatment {
  const plan = planChange(change)
  if ('unansweredCents' in plan) return change.treatment
  const { priceCents, paidCents } = plan.money
  return {
    ...change.treatment,
    status: change.changes.status ?? change.treatment.status,
    price_cents: priceCents,
    pending_balance_cents: priceCents - paidCents,
    amount_paid_cents: paidCents,
  }
}

/** Nothing when it can be saved as it is. Who may not charge has nothing to say about the money */
export function findQuestion(change: Change, canCharge: boolean): ChangeQuestion | undefined {
  if (!canCharge) return undefined
  const { treatment, changes } = change
  const plan = planChange(change)
  if ('unansweredCents' in plan) return 'money'

  const isCompleting = changes.status === 'completed' && treatment.status !== 'completed'
  return isCompleting && plan.money.priceCents > plan.money.paidCents ? 'charge' : undefined
}

/** Whether a change says something of the money, and then it has to be the money that the person saw */
export const saysMoney = ({ pending_balance_cents, money_answer }: TreatmentChanges): boolean =>
  pending_balance_cents !== undefined || money_answer !== undefined

/**
 * What the person reads when a change was saved, if something happened with the money. With the treatment
 * as it was stored, because giving back the money of one that is done refunds it instead of cancelling it.
 */
export function describeSavedChange(t: Translate, changes: TreatmentChanges, saved?: Partial<Treatment>): string | undefined {
  const { status, price_cents: price, money_answer, pending_balance_cents: owes, expected_money } = changes
  const before = expected_money?.[0] ?? { price_cents: 0, balance_cents: 0 }
  if (money_answer === 'returned' && saved?.is_refunded) return t('treatments.refund.success')
  if (money_answer === 'credit' && saved?.credit_left_cents) {
    return t('treatments.money.leftInFavor', { amount: formatCurrency(saved.credit_left_cents) })
  }
  if (money_answer === 'credit' && price !== undefined) {
    return t('treatments.money.restInFavor', { amount: formatCurrency(before.price_cents - before.balance_cents - price) })
  }
  const isCharged = owes !== undefined && owes < before.balance_cents
  return status === 'completed' && isCharged ? t('treatments.complete.charged') : undefined
}
