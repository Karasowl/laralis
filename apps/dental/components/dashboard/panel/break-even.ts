import { profitPlan, type ProfitPlan } from '@/lib/calc/profit-goal'
import { EquilibriumCalculator } from '@/hooks/use-equilibrium'
import {
  calculateWorkingDaysInRange,
  estimateConfiguredWorkingDaysInRange,
  getEffectivePattern,
  type WorkingDaysConfig,
} from '@/lib/calc/dates'
import { amountOfMonth, type DatedCost } from '@/lib/calc/fixed-costs'
import { prorateMonthlyAmountForRange } from '@/lib/calc/metrics'
import { clinicToday, parseLocalDate } from '@/lib/date-utils'
import type { PeriodRange } from './panel-period'

/** What the clinic configured, as each route sends it. None of it depends on the period. */
export interface BreakEvenAnswers {
  fixedCosts: { data: DatedCost[] }
  assets: { data: { monthly_depreciation_cents: number } }
  time: {
    data: {
      work_days?: number | null
      monthly_profit_goal_cents?: number | null
      monthly_goal_cents?: number | null
      working_days_config?: WorkingDaysConfig | null
    } | null
  }
  variableCost: {
    data: { variableCostPercentage: number; sampleSize: number; period?: { days: number } }
  }
}

/** What the clinic did in a period. While the server does not say it, the calendar decides. */
export interface PeriodActivity {
  /** First day with costs to pay, in the month of the first record. */
  active_from?: string
  /** Days that went by since the first record. Today counts once a patient was seen. */
  elapsed_from?: string
  elapsed_to?: string
  /** Different days with a completed treatment. */
  worked_days?: number
}

export interface BreakEvenNumbers {
  /** noCosts: the clinic has not typed any. unreachable: the variable cost takes all the income. */
  status: 'noCosts' | 'unreachable' | 'ready'
  /** Fixed costs plus depreciation for the days of the period. */
  fixedCostsCents: number
  profitPlan?: ProfitPlan | null
  breakEvenCents: number
  /** What the month is measured against without a goal: the break-even point, nothing made up on top. */
  suggestedTargetCents: number
  safetyMarginPercentage: number
  variableCostPercentage: number
  contributionMargin: number
  variableCostSource: 'calculated' | 'fallback'
  variableCostSampleSize: number
  variableCostDays: number
  workDays: number
  /** weekdays: the ones marked. detected: the usual ones. monthly: a typed number. assumed: nothing was set. */
  workDaysSource?: 'weekdays' | 'detected' | 'monthly' | 'assumed'
  workedDays: number
  remainingWorkDays: number
}

const DEFAULT_WORK_DAYS = 20
const DEFAULT_VARIABLE_COST_PERCENTAGE = 35
/** Only the clinic decides how much to ask for above its costs, and the simulator lets it try. */
const SAFETY_MARGIN_PERCENTAGE = 0
const VARIABLE_COST_DAYS = 90

type TimeAnswer = BreakEvenAnswers['time']['data']

/** Where the working days of the month come from, so the screens can tell it. */
function sourceOfWorkDays(time: TimeAnswer): BreakEvenNumbers['workDaysSource'] {
  const week = time?.working_days_config
  if (week) return getEffectivePattern(week) === week.manual ? 'weekdays' : 'detected'
  return Number(time?.work_days) > 0 ? 'monthly' : 'assumed'
}

export function buildBreakEven(
  answers: BreakEvenAnswers,
  range: PeriodRange,
  now: Date = clinicToday(),
  activity: PeriodActivity = {}
): BreakEvenNumbers {
  // "All time" does not pay the rent of the years before the clinic had records
  const { active_from: from = range.from } = activity
  const { elapsed_from: elapsedFrom = from, elapsed_to: elapsedTo } = activity

  const depreciationCents = Number(answers.assets.data.monthly_depreciation_cents || 0)
  const addCosts = (amountOf: (cost: DatedCost) => number | null | undefined) =>
    answers.fixedCosts.data.reduce((sum, cost) => sum + Number(amountOf(cost) || 0), depreciationCents)
  const monthlyFixedCents = addCosts(cost => cost.amount_cents)
  // A rent that went up leaves the months before with the one that they had
  const fixedCostsCents = prorateMonthlyAmountForRange(
    month => addCosts(cost => amountOfMonth(cost, month)), from, range.to)

  const time = answers.time.data
  const countDays = (first: string, last: string) => (time?.working_days_config
    ? calculateWorkingDaysInRange(
        parseLocalDate(first), parseLocalDate(last), getEffectivePattern(time.working_days_config)
      )
    : estimateConfiguredWorkingDaysInRange(
        parseLocalDate(first), parseLocalDate(last), Number(time?.work_days) || DEFAULT_WORK_DAYS, now
      )
  )
  const days = countDays(from, range.to)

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
    profitPlan: profitPlan(time?.monthly_profit_goal_cents, {
      fixedCostsCents, contributionMargin: result.contributionMargin, workDays: days.workingDays,
    }),
    breakEvenCents: isReachable ? result.breakEvenRevenueCents : 0,
    suggestedTargetCents: isReachable ? result.monthlyTargetCents : 0,
    safetyMarginPercentage: SAFETY_MARGIN_PERCENTAGE,
    variableCostPercentage,
    contributionMargin: result.contributionMargin,
    variableCostSource: hasSample ? 'calculated' : 'fallback',
    variableCostSampleSize: sampleSize,
    variableCostDays: period?.days ?? VARIABLE_COST_DAYS,
    workDays: days.workingDays,
    workDaysSource: sourceOfWorkDays(time),
    // A clinic can open more days than its settings say, and they were days of work
    workedDays: elapsedTo
      ? Math.max(countDays(elapsedFrom, elapsedTo).workingDays, activity.worked_days ?? 0)
      : days.elapsedWorkingDays,
    remainingWorkDays: elapsedTo
      ? days.workingDays - countDays(from, elapsedTo).workingDays
      : days.remainingWorkingDays,
  }
}
