import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { currentMonthRange } from '@/components/dashboard/panel/panel-period'
import { EquilibriumCalculator } from '@/hooks/use-equilibrium'
import { estimateConfiguredWorkingDaysInRange } from '@/lib/calc/dates'
import { parseLocalDate } from '@/lib/date-utils'

export interface Scenario {
  workDays: number
  variableCostPercentage: number
  safetyMarginPercentage: number
  /** Goal typed by the clinic, zero when the target comes from the safety margin. */
  manualTargetCents: number
}

export interface ScenarioForm {
  workDays: string
  variableCostPercentage: string
  safetyMarginPercentage: string
  manualMonthlyTarget: string
}

export type ScenarioField = keyof ScenarioForm

/** noCosts: nothing to reach yet. unreachable: the variable cost takes all the income. */
export type ScenarioStatus = 'noCosts' | 'unreachable' | 'reached' | 'pending'

const round = (value: number) => Number((Number.isFinite(value) ? value : 0).toFixed(1))

/** The numbers of the clinic today, with its own goal when it saved one. */
export function baseScenario(numbers: BreakEvenNumbers, savedGoalCents: number | null): Scenario {
  return {
    workDays: numbers.workDays,
    variableCostPercentage: numbers.variableCostPercentage,
    safetyMarginPercentage: numbers.safetyMarginPercentage,
    manualTargetCents: Math.max(0, savedGoalCents ?? 0),
  }
}

/** Working days that went by and that are left, for the days per month of the scenario. */
function countDays(numbers: BreakEvenNumbers, workDays: number, now: Date) {
  if (workDays === numbers.workDays) {
    return { worked: numbers.workedDays, remaining: numbers.remainingWorkDays }
  }
  const month = currentMonthRange(now)
  const days = estimateConfiguredWorkingDaysInRange(
    parseLocalDate(month.from),
    parseLocalDate(month.to),
    workDays,
    now
  )
  return { worked: days.elapsedWorkingDays, remaining: days.remainingWorkingDays }
}

export function evaluateScenario(
  numbers: BreakEvenNumbers,
  currentRevenueCents: number,
  scenario: Scenario,
  now: Date = new Date()
) {
  const { manualTargetCents } = scenario
  const days = countDays(numbers, scenario.workDays, now)
  const result = EquilibriumCalculator.calculate(
    numbers.fixedCostsCents,
    scenario.variableCostPercentage,
    scenario.workDays,
    scenario.safetyMarginPercentage,
    manualTargetCents || undefined
  )
  const { revenueGapCents, daysToBreakEven } = EquilibriumCalculator.calculateProgress(
    currentRevenueCents,
    result.monthlyTargetCents,
    result.dailyTargetCents,
    days.worked
  )

  const isUnreachable = numbers.fixedCostsCents > 0 && result.contributionMargin <= 0
  const status: ScenarioStatus = isUnreachable
    ? 'unreachable'
    : result.monthlyTargetCents <= 0
      ? 'noCosts'
      : revenueGapCents > 0 ? 'pending' : 'reached'
  const targetSource = manualTargetCents <= 0
    ? 'margin' as const
    : manualTargetCents >= result.breakEvenRevenueCents ? 'goal' as const : 'goalBelowBreakEven' as const

  return {
    ...result,
    revenueGapCents,
    /** Goes over 100 when the month collected more than the target. */
    progressPercentage: result.monthlyTargetCents > 0
      ? (currentRevenueCents / result.monthlyTargetCents) * 100
      : 0,
    /** At the real pace. Null while nothing was collected, there is no pace yet. */
    daysToTarget: currentRevenueCents > 0 ? daysToBreakEven : null,
    dailyNeededCents: Math.ceil(revenueGapCents / Math.max(1, days.remaining)),
    remainingWorkingDays: days.remaining,
    status,
    targetSource,
  }
}

export function scenarioToForm(scenario: Scenario): ScenarioForm {
  return {
    workDays: String(scenario.workDays),
    variableCostPercentage: String(round(scenario.variableCostPercentage)),
    safetyMarginPercentage: String(round(scenario.safetyMarginPercentage)),
    manualMonthlyTarget: scenario.manualTargetCents > 0 ? (scenario.manualTargetCents / 100).toFixed(2) : '',
  }
}

/** An untouched field keeps the exact value of `base`, the form only shows one decimal. */
export function parseScenarioForm(
  form: ScenarioForm,
  base: Scenario
): { scenario?: Scenario; invalid: ScenarioField[] } {
  const number = (text: string) => (text.trim() === '' ? NaN : Number(text))
  const inRange = (value: number, min: number, max: number) => value >= min && value <= max

  const workDays = number(form.workDays)
  const variableCostPercentage = number(form.variableCostPercentage)
  const safetyMarginPercentage = number(form.safetyMarginPercentage)
  const manualTarget = form.manualMonthlyTarget.trim() === '' ? 0 : Number(form.manualMonthlyTarget)

  const invalid: ScenarioField[] = []
  if (!Number.isInteger(workDays) || !inRange(workDays, 1, 31)) invalid.push('workDays')
  if (!inRange(variableCostPercentage, 0, 100)) invalid.push('variableCostPercentage')
  if (!inRange(safetyMarginPercentage, 0, 200)) invalid.push('safetyMarginPercentage')
  if (!Number.isFinite(manualTarget) || manualTarget < 0) invalid.push('manualMonthlyTarget')
  if (invalid.length > 0) return { invalid }

  const shown = scenarioToForm(base)
  return {
    invalid,
    scenario: {
      workDays,
      variableCostPercentage: form.variableCostPercentage === shown.variableCostPercentage
        ? base.variableCostPercentage
        : variableCostPercentage,
      safetyMarginPercentage: form.safetyMarginPercentage === shown.safetyMarginPercentage
        ? base.safetyMarginPercentage
        : safetyMarginPercentage,
      manualTargetCents: Math.round(manualTarget * 100),
    },
  }
}

/** Compared as the form shows them, a hidden decimal is not a change. */
export function isSameScenario(a: Scenario, b: Scenario): boolean {
  const [first, second] = [scenarioToForm(a), scenarioToForm(b)]
  return (Object.keys(first) as ScenarioField[]).every((field) => first[field] === second[field])
}
