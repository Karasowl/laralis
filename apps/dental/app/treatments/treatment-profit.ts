import { getStoredCostBasis, getTreatmentCostCents } from './treatment-form-values'

interface TreatmentAmounts {
  price_cents: number
  fixed_per_minute_cents?: number | null
  variable_cost_cents?: number | null
  minutes: number
  status: string
  is_refunded?: boolean
}

/**
 * What the clinic earned with a treatment, by the same rule as the reports: a refund gives the
 * money back but the time and the materials are already spent. Null when it was cancelled.
 */
export function getTreatmentProfitCents(treatment: TreatmentAmounts): number | null {
  if (treatment.status === 'cancelled') return null

  const costCents = getTreatmentCostCents(getStoredCostBasis(treatment), treatment.minutes)
  return (treatment.is_refunded ? 0 : treatment.price_cents || 0) - costCents
}
