import { EquilibriumCalculator } from '@/hooks/use-equilibrium'
import {
  calculateWorkingDaysInRange,
  estimateConfiguredWorkingDaysInRange,
  getEffectivePattern,
  type WorkingDaysConfig,
} from '@/lib/calc/dates'
import { prorateMonthlyAmountForRange } from '@/lib/calc/metrics'
import { parseLocalDate } from '@/lib/date-utils'
import type { PeriodRange } from './panel-period'

/** What the clinic configured, as each route sends it. None of it depends on the period. */
export interface BreakEvenAnswers {
  fixedCosts: { data: { amount_cents: number }[] }
  assets: { data: { monthly_depreciation_cents: number } }
  time: {
    data: {
      work_days?: number | null
      monthly_goal_cents?: number | null
      working_days_config?: WorkingDaysConfig | null
    } | null
  }
  variableCost: {
    data: { variableCostPercentage: number; sampleSize: number; period?: { days: number } }
  }
}

export interface BreakEvenNumbers {
  /** noCosts: the clinic has not typed any. unreachable: the variable cost takes all the income. */
  status: 'noCosts' | 'unreachable' | 'ready'
  /** Fixed costs plus depreciation for the days of the period. */
  fixedCostsCents: number
  breakEvenCents: number
  /** Break-even point plus the safety margin the app suggests. */
  suggestedTargetCents: number
  safetyMarginPercentage: number
  variableCostPercentage: number
  contributionMargin: number
  variableCostSource: 'calculated' | 'fallback'
  variableCostSampleSize: number
  variableCostDays: number
  workDays: number
  workedDays: number
  remainingWorkDays: number
}

const DEFAULT_WORK_DAYS = 20
const DEFAULT_VARIABLE_COST_PERCENTAGE = 35
const SAFETY_MARGIN_PERCENTAGE = 20
const VARIABLE_COST_DAYS = 90

export function buildBreakEven(
  answers: BreakEvenAnswers,
  range: PeriodRange,
  now: Date = new Date()
): BreakEvenNumbers {
  const from = parseLocalDate(range.from)
  const to = parseLocalDate(range.to)

  const monthlyFixedCents = answers.fixedCosts.data.reduce((sum, cost) => sum + Number(cost.amount_cents || 0), 0)
    + Number(answers.assets.data.monthly_depreciation_cents || 0)
  const fixedCostsCents = prorateMonthlyAmountForRange(monthlyFixedCents, range.from, range.to)

  const time = answers.time.data
  const days = time?.working_days_config
    ? calculateWorkingDaysInRange(from, to, getEffectivePattern(time.working_days_config))
    : estimateConfiguredWorkingDaysInRange(from, to, Number(time?.work_days) || DEFAULT_WORK_DAYS, now)

  const { variableCostPercentage: measured, sampleSize, period } = answers.variableCost.data
  const hasSample = sampleSize > 0
  const variableCostPercentage = hasSample ? measured : DEFAULT_VARIABLE_COST_PERCENTAGE

  const result = EquilibriumCalculator.calculate(
    fixedCostsCents,
    variableCostPercentage,
    days.workingDays,
    SAFETY_MARGIN_PERCENTAGE
  )

  // When the variable cost takes all the income no amount covers the fixed costs
  const isReachable = result.contributionMargin > 0

  return {
    status: monthlyFixedCents <= 0 ? 'noCosts' : isReachable ? 'ready' : 'unreachable',
    fixedCostsCents,
    breakEvenCents: isReachable ? result.breakEvenRevenueCents : 0,
    suggestedTargetCents: isReachable ? result.monthlyTargetCents : 0,
    safetyMarginPercentage: SAFETY_MARGIN_PERCENTAGE,
    variableCostPercentage,
    contributionMargin: result.contributionMargin,
    variableCostSource: hasSample ? 'calculated' : 'fallback',
    variableCostSampleSize: sampleSize,
    variableCostDays: period?.days ?? VARIABLE_COST_DAYS,
    workDays: days.workingDays,
    workedDays: days.elapsedWorkingDays,
    remainingWorkDays: days.remainingWorkingDays,
  }
}
