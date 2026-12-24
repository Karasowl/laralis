/**
 * Break-even point of a clinic and progress of the period towards it.
 * Money in cents, percentages from 0 to 100.
 */
export interface EquilibriumTargets {
  /** What is left of each 100 of income after the materials. */
  contributionMargin: number
  breakEvenRevenueCents: number
  dailyTargetCents: number
  safetyMarginCents: number
  safetyMarginPercentage: number
  monthlyTargetCents: number
}

export interface EquilibriumProgress {
  revenueGapCents: number
  daysToBreakEven: number
  progressPercentage: number
}

/**
 * With materials that cost almost as much as the price the goal grows without limit.
 * It stops at one hundred times the fixed costs: no clinic gets there, and the screens
 * can still divide it by days and patients.
 */
const MIN_USABLE_MARGIN = 1
const DAYS_ROUNDING_TOLERANCE = 0.01

export class EquilibriumCalculator {
  static calculate(
    fixedCostsCents: number,
    variableCostPercentage: number,
    workDays: number,
    safetyMarginPercentage: number = 20,
    manualMonthlyTargetCents?: number
  ): EquilibriumTargets {
    const contributionMargin = Math.max(0, 100 - variableCostPercentage)

    const breakEvenRevenueCents = Math.round(
      fixedCostsCents / (Math.max(contributionMargin, MIN_USABLE_MARGIN) / 100)
    )

    const monthlyTargetCents = manualMonthlyTargetCents && manualMonthlyTargetCents > 0
      ? Math.max(breakEvenRevenueCents, manualMonthlyTargetCents)
      : Math.round(breakEvenRevenueCents * (1 + Math.max(0, safetyMarginPercentage) / 100))

    const safetyMarginCents = Math.max(0, monthlyTargetCents - breakEvenRevenueCents)

    return {
      contributionMargin,
      breakEvenRevenueCents,
      dailyTargetCents: workDays > 0 ? Math.round(monthlyTargetCents / workDays) : 0,
      safetyMarginCents,
      safetyMarginPercentage: breakEvenRevenueCents > 0
        ? (safetyMarginCents / breakEvenRevenueCents) * 100
        : 0,
      monthlyTargetCents,
    }
  }

  static calculateProgress(
    currentRevenueCents: number,
    targetRevenueCents: number,
    dailyTargetCents: number,
    actualDaysWorked?: number
  ): EquilibriumProgress {
    const revenueGapCents = Math.max(0, targetRevenueCents - currentRevenueCents)

    // Days left at the CURRENT pace. Without income yet, at the pace of the goal.
    const currentDailyRevenue = actualDaysWorked && actualDaysWorked > 0
      ? currentRevenueCents / actualDaysWorked
      : 0
    const dailyPace = currentDailyRevenue > 0 ? currentDailyRevenue : dailyTargetCents
    // The daily goal is rounded to a cent: 18.00001 days are 18, not 19
    const daysToBreakEven = dailyPace > 0 && revenueGapCents > 0
      ? Math.max(1, Math.ceil(revenueGapCents / dailyPace - DAYS_ROUNDING_TOLERANCE))
      : 0

    // Over 100 when the goal was passed. The bar on screen has its own limit.
    const progressPercentage = targetRevenueCents > 0
      ? (currentRevenueCents / targetRevenueCents) * 100
      : 0

    return { revenueGapCents, daysToBreakEven, progressPercentage }
  }
}
