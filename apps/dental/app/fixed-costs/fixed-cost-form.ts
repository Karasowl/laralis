import { z } from 'zod'
import { changedValues } from '@/app/assets/changed-values'
import type { FixedCost, FixedCostChanges } from '@/hooks/use-fixed-costs'
import { defaultStart, paymentOf, toMonthlyCents } from '@/lib/calc/fixed-costs'
import { centsToPesos, pesosToCents } from '@/lib/money'
import type { FixedCostFrequency } from '@/lib/types'
import { zFixedCostForm } from '@/lib/zod'

export const fixedCostFormSchema = zFixedCostForm.extend({ effective_from: z.string().nullable().optional() })
export type FixedCostFormData = z.output<typeof fixedCostFormSchema>

/** The amount stays as the person typed it. The schema converts it to cents when saving. */
export interface FixedCostFormValues {
  category: string
  concept: string
  frequency: FixedCostFrequency
  amount_pesos: string | number
  /** YYYY-MM or null for always. Undefined until the person chooses, because it follows the amount */
  effective_from?: string | null
}

/** A stored cost opens with the payment of its receipt, not with the part that belongs to one month */
export function toFormValues(cost: FixedCost | null): FixedCostFormValues {
  const payment = cost && paymentOf(cost)
  return {
    category: cost?.category ?? '',
    concept: cost?.concept ?? '',
    frequency: payment?.frequency ?? 'monthly',
    amount_pesos: payment ? centsToPesos(payment.payment_cents) : '',
    effective_from: undefined,
  }
}

const startOf = (chosen: string | null | undefined, cost: FixedCost | null, amountCents: number, thisMonth: string) =>
  chosen === undefined ? defaultStart(cost, amountCents, thisMonth) : chosen

/** What the cost will take in a month and since when, while the person types */
export function monthlyPlan(values: FixedCostFormValues, cost: FixedCost | null, thisMonth: string) {
  const paymentCents = pesosToCents(Number(values.amount_pesos)) || 0
  // An amount that cannot be read yet does not change the stored one
  const amountCents = paymentCents > 0 ? toMonthlyCents(paymentCents, values.frequency) : cost?.amount_cents ?? 0
  return { amountCents, effectiveFrom: startOf(values.effective_from, cost, amountCents, thisMonth) }
}

/** Everything for a new cost. For one that existed, only what changed */
export function changesToSend(data: FixedCostFormData, cost: FixedCost | null, thisMonth: string): Partial<FixedCostChanges> {
  const { category, concept, frequency, amount_pesos: amount_cents } = data
  const effective_from = startOf(data.effective_from, cost, toMonthlyCents(amount_cents, frequency), thisMonth)
  const sent: FixedCostChanges = { category, concept, amount_cents, frequency, effective_from }
  if (!cost) return sent

  const stored = paymentOf(cost)
  const changes = changedValues(sent, {
    category: cost.category,
    concept: cost.concept,
    amount_cents: stored.payment_cents,
    frequency: stored.frequency,
    effective_from: cost.effective_from ?? null,
  })
  // An amount means nothing without its frequency and its month
  const isAnotherPayment = 'amount_cents' in changes || 'frequency' in changes
  return isAnotherPayment ? { ...changes, amount_cents, frequency, effective_from } : changes
}
