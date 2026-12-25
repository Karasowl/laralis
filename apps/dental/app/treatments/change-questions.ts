import { readMoney } from '@/app/api/treatments/treatment-money'
import type { SaveResult, Treatment } from '@/hooks/use-treatments'
import { planMoneyChange } from '@/lib/calc/treatment-money'
import { getTreatmentOutstandingBalanceCents } from '@/lib/calc/treatment-payment'
import { formatCurrency } from '@/lib/money'
import { isFutureDate, type MoneyOnScreen, type TreatmentChanges } from './treatment-form-values'

type Translate = (key: string, values?: Record<string, string | number>) => string

/** What the person has to decide before a change of a treatment is saved, from the menu or from the form */
export type ChangeQuestion =
  /** It is done, but on a day that has not come */
  | 'future'
  /** It is done for nothing: a courtesy, or a price that is missing. The server asks it, because it knows the catalog */
  | 'courtesy'
  /** It is done and something is owed: charge it now, or later */
  | 'charge'
  /** What happened with the money that was paid and has no place in the treatment anymore */
  | 'money'
  /** What it left in favor of the patient was already used. It opens again owing everything, or not at all */
  | 'credit_used'

export interface Change {
  /** As it is saved now, or `NOT_SAVED` when it is a new one */
  treatment: Treatment
  changes: TreatmentChanges
  /** They already said that the day is the right one */
  isDayRight?: boolean
}

/** What a new treatment changes. Its form already asks for its money */
export const NOT_SAVED = { status: 'pending', price_cents: 0, amount_paid_cents: 0, pending_balance_cents: 0 } as Treatment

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
    // The window says in which month the money is going to count
    treatment_date: change.changes.treatment_date ?? change.treatment.treatment_date,
    price_cents: priceCents,
    pending_balance_cents: priceCents - paidCents,
    amount_paid_cents: paidCents,
  }
}

/** Almost always somebody typed another date. What was saved like that before is not asked again */
function isDoneAhead({ treatment, changes }: Change): boolean {
  if (changes.status === undefined && changes.treatment_date === undefined) return false
  const { status, treatment_date } = { ...treatment, ...changes }
  return status === 'completed' && isFutureDate(treatment_date)
}

/** Nothing when it can be saved as it is. Who may not charge has nothing to say about the money */
export function findQuestion(change: Change, canCharge: boolean): ChangeQuestion | undefined {
  if (!change.isDayRight && isDoneAhead(change)) return 'future'
  if (!canCharge) return undefined
  const { treatment, changes } = change
  const plan = planChange(change)
  if ('unansweredCents' in plan) return 'money'

  const isCompleting = changes.status === 'completed' && treatment.status !== 'completed'
  return isCompleting && plan.money.priceCents > plan.money.paidCents ? 'charge' : undefined
}

/** What a window says of the money of a treatment */
export const moneyOnScreen = (treatment: Treatment): MoneyOnScreen => ({
  price_cents: treatment.price_cents,
  balance_cents: getTreatmentOutstandingBalanceCents(treatment),
  status: treatment.status,
  credit_left_cents: treatment.credit_left_cents ?? 0,
})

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

/** Why a change was refused, with the treatment as it is now */
interface Refusal {
  code: string
  status?: string
  price_cents?: number
  balance_cents?: number
}

/** What was sent is not about the treatment of now */
const MOVED = ['balance_changed', 'changed_state']

/**
 * Whether it is already as `changes` asks, so the first try was saved and only its answer got lost. The server
 * knows by itself the ones that moved credit, and what it refuses of those is what somebody else did.
 */
export function isAlreadySo(changes: TreatmentChanges, { code, status, price_cents, balance_cents }: Refusal): boolean {
  if (code === 'ALREADY_REFUNDED') return changes.money_answer === 'returned'
  if (!MOVED.includes(code) || changes.money_answer || changes.credit_cents) return false
  const onScreen = changes.expected_money?.[0]
  return price_cents === (changes.price_cents ?? onScreen?.price_cents)
    && balance_cents === (changes.pending_balance_cents ?? onScreen?.balance_cents)
    && (code === 'balance_changed' || status === changes.status)
}
