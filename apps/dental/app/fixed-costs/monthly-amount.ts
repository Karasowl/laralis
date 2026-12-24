import type { FixedCostFrequency } from '@/lib/types'

const PAYMENTS_PER_YEAR: Record<FixedCostFrequency, number> = {
  monthly: 12,
  weekly: 52,
  biweekly: 26,
  quarterly: 4,
  yearly: 1,
}

/** Fixed costs are stored as what they cost in a month, whatever the way they are paid */
export function toMonthlyCents(paymentCents: number, frequency: FixedCostFrequency): number {
  return Math.round((paymentCents * PAYMENTS_PER_YEAR[frequency]) / 12)
}
