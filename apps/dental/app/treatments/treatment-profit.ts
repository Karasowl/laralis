import { isCancelledStatus } from '@/lib/calc/treatment-money'
import { getStoredCostBasis, getTreatmentCostCents } from './treatment-form-values'

interface TreatmentAmounts {
  price_cents: number
  fixed_per_minute_cents?: number | null
  variable_cost_cents?: number | null
  minutes: number
  status: string
  is_refunded?: boolean
}

export interface TreatmentProfit {
  profitCents: number
  /** Nobody recorded what it costs, so the profit would be the whole price */
  isCostMissing: boolean
}

/**
 * What the clinic earned with a treatment, by the same rule as the reports: a refund gives the
 * money back but the time and the materials are already spent. Null until it is done: an
 * appointment has not earned anything yet.
 */
export function getTreatmentProfit(treatment: TreatmentAmounts): TreatmentProfit | null {
  const isDone = treatment.status === 'completed' || (treatment.is_refunded && !isCancelledStatus(treatment.status))
  if (!isDone) return null

  const costCents = getTreatmentCostCents(getStoredCostBasis(treatment), treatment.minutes)
  return {
    profitCents: (treatment.is_refunded ? 0 : treatment.price_cents || 0) - costCents,
    isCostMissing: costCents <= 0,
  }
}
