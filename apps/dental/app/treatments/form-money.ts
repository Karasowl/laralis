import { centsToPesos, pesosToCents } from '@/lib/money'
import type { TreatmentFormData } from './treatment-form-values'

/**
 * The money of the treatment form, in pesos as it is typed. `paid` is what was already paid and
 * `pending_balance` what is owed, and one follows from the other. Of one that is still ahead the person
 * types the first, which is its deposit. Of one that is done, the second.
 */
type FormMoney = Pick<TreatmentFormData, 'paid' | 'pending_balance'>

/** Not when an amount was typed behind the one that was there: 300 after 850.75 reads 850.75300 */
export function hasWholeCents(pesos: number): boolean {
  const cents = pesos * 100
  return Math.abs(cents - Math.round(cents)) < 1e-6
}

/** In pesos, or nothing at all. An empty box says it better than a zero */
const orNothing = (cents: number) => (cents > 0 ? centsToPesos(cents) : undefined)

/** What is owed with what the form says, in cents */
export function owedCents({ status, sale_price, paid, pending_balance }: Partial<TreatmentFormData>): number {
  if (status !== 'pending') return pesosToCents(pending_balance ?? 0)
  return Math.max(0, pesosToCents(sale_price ?? 0) - pesosToCents(paid ?? 0))
}

/** What the form says, as it is saved */
export function toStoredMoney(values: TreatmentFormData) {
  return { price_cents: pesosToCents(values.sale_price ?? 0), pending_balance_cents: owedCents(values) }
}

/** The money of a saved treatment. What was paid is known, so another price leaves it as it is */
export function moneyToFormValues(priceCents: number, balanceCents: number, status: TreatmentFormData['status']) {
  const paidCents = Math.max(0, priceCents - balanceCents)
  return {
    sale_price: centsToPesos(priceCents),
    pending_balance: orNothing(balanceCents),
    // The box of a deposit is empty when there is none
    paid: status === 'pending' ? orNothing(paidCents) : centsToPesos(paidCents),
  }
}

/**
 * The same money with another state. One that is done counts as paid until somebody says what is owed, so a
 * new one without a deposit is paid. One that was saved owes what it owed.
 */
export function moneyWithStatus(
  values: TreatmentFormData,
  status: TreatmentFormData['status'],
  isNew: boolean
): FormMoney {
  const { paid, pending_balance } = values
  if ((values.status === 'pending') === (status === 'pending')) return { paid, pending_balance }

  if (values.status === 'pending') {
    if (isNew && !paid) return { paid: undefined, pending_balance: undefined }
    return { paid: paid ?? 0, pending_balance: orNothing(owedCents(values)) }
  }
  // Known, so it is not worked out again: with a price under it, it would be forgotten
  if (paid !== undefined) return { paid: orNothing(pesosToCents(paid)), pending_balance }
  if (isNew && !pending_balance) return { paid: undefined, pending_balance: undefined }
  return { paid: orNothing(pesosToCents(values.sale_price ?? 0) - pesosToCents(pending_balance ?? 0)), pending_balance }
}

/**
 * What is owed with another price. What was already paid stays the same, so the balance is what moves.
 * Under what was paid nothing is owed, and before saving it somebody says what happened with the rest.
 */
export function balanceWithPrice({ paid, pending_balance }: FormMoney, price: number): FormMoney['pending_balance'] {
  return paid === undefined ? pending_balance : orNothing(pesosToCents(price) - pesosToCents(paid))
}

/**
 * What the copies add up to, in cents. Each one is saved with the whole price and the whole balance, so
 * it is what the patient ends up paying or owing. Nothing when there is only one.
 */
export function sumOfCopies(quantity: number | undefined, pesos: number | null | undefined): number | undefined {
  if (!Number.isInteger(quantity) || Number(quantity) < 2 || Number(quantity) > 100) return undefined
  const cents = pesosToCents(pesos ?? 0)
  return cents > 0 && Number.isFinite(cents) ? Number(quantity) * cents : undefined
}
