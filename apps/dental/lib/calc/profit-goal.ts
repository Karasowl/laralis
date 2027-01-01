/** A profit target is what should remain after the entire cost plan, including salaries and depreciation. */
export interface ProfitBasis {
  fixedCostsCents: number
  contributionMargin: number
  workDays: number
  variableCostSource?: 'calculated' | 'fallback'
}

export interface ProfitPlan {
  profitCents: number
  revenueCents: number
  dailyCents: number | null
}

/** Round up so collecting the target covers the last cent of the desired profit. */
export function profitPlan(profitCents: number | null | undefined, basis: ProfitBasis): ProfitPlan | null {
  const { fixedCostsCents, contributionMargin, workDays } = basis
  if (!profitCents || profitCents < 0 || !Number.isSafeInteger(profitCents)
    || !(contributionMargin > 0 && contributionMargin <= 100)) return null
  const required = (fixedCostsCents + profitCents) * 100 / contributionMargin
  const revenueCents = Math.ceil(required - Number.EPSILON * required)
  if (!Number.isSafeInteger(revenueCents) || revenueCents <= 0) return null
  return { profitCents, revenueCents, dailyCents: workDays > 0 ? Math.ceil(revenueCents / workDays) : null }
}

export type GoalSaved = (revenueCents: number | null, profitCents?: number | null) => void
