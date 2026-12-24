/**
 * What a fixed cost takes in each month, in cents. Whatever the way it is paid, it is stored as what
 * it costs in a month, with the month since when it costs that. So the rent that goes up today leaves
 * the months before as they were.
 */
import type { FixedCostFrequency } from '@/lib/types'

const PAYMENTS_PER_YEAR: Record<FixedCostFrequency, number> = {
  monthly: 12,
  weekly: 52,
  // The 15th and the last day of the month, not every 14 days
  biweekly: 24,
  quarterly: 4,
  yearly: 1,
}

/** What a payment represents in one month */
export function toMonthlyCents(paymentCents: number, frequency: FixedCostFrequency): number {
  return Math.round((paymentCents * PAYMENTS_PER_YEAR[frequency]) / 12)
}

/** An amount that a cost had since a month, until the next amount starts. Null is since always */
export interface PreviousAmount {
  from: string | null
  amount_cents: number
}

export interface DatedCost {
  /** What it costs in this month and in the next ones */
  amount_cents?: number | null
  /** YYYY-MM since when it costs that. Without it, since always */
  effective_from?: string | null
  /** What it cost before, from the oldest to the newest */
  previous_amounts?: PreviousAmount[] | null
}

/** What a fixed cost was in a month (YYYY-MM). Null in the months when the clinic did not have it yet */
export function amountOfMonth(cost: DatedCost, month: string): number | null {
  const amounts = [...(cost.previous_amounts ?? []), { from: cost.effective_from ?? null, amount_cents: cost.amount_cents }]
  const inForce = amounts.filter(({ from }) => !from || from <= month).at(-1)
  return inForce ? Number(inForce.amount_cents) || 0 : null
}

/** The fixed costs that a clinic had in a month (YYYY-MM), each one with what it cost in that month */
export function fixedCostsOfMonth<T extends DatedCost>(costs: T[], month: string): Array<T & { amount_cents: number }> {
  return costs.flatMap((cost) => {
    const amount_cents = amountOfMonth(cost, month)
    return amount_cents === null ? [] : [{ ...cost, amount_cents }]
  })
}

/**
 * Since when an amount applies when nobody says it. A new cost was already being paid, almost always
 * before writing it down. Another amount starts this month, and the same one stays where it was.
 */
export function defaultStart(cost: DatedCost | null, amountCents: number, thisMonth: string): string | null {
  if (!cost) return null
  return amountCents === cost.amount_cents ? cost.effective_from ?? null : thisMonth
}

/** The dates and amounts of a cost once it takes another amount since a month. Null replaces every month. */
export function withAmountSince(cost: DatedCost, amountCents: number, from: string | null) {
  const isBefore = (month: string | null) => from !== null && (month === null || month < from)
  const since = cost.effective_from ?? null
  const previous_amounts = (cost.previous_amounts ?? []).filter((amount) => isBefore(amount.from))
  // The same amount was only written with another month
  if (cost.amount_cents !== amountCents && isBefore(since)) {
    previous_amounts.push({ from: since, amount_cents: cost.amount_cents ?? 0 })
  }
  return { amount_cents: amountCents, effective_from: from, previous_amounts }
}

interface StoredPayment {
  amount_cents: number
  frequency?: FixedCostFrequency | null
  payment_cents?: number | null
}

/**
 * How often a cost is paid and how much each time, as the person wrote it. What was saved without it,
 * or got another amount since then, is a payment of every month.
 */
export function paymentOf({ amount_cents, frequency, payment_cents }: StoredPayment) {
  const isKnown = frequency && payment_cents && toMonthlyCents(payment_cents, frequency) === amount_cents
  return isKnown
    ? { frequency, payment_cents }
    : { frequency: 'monthly' as const, payment_cents: amount_cents }
}
