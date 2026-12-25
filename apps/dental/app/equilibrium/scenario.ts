import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { daysAtPace } from '@/components/dashboard/panel/monthly-goal'
import { EquilibriumCalculator } from '@/hooks/use-equilibrium'

export interface Scenario {
  workDays: number
  variableCostPercentage: number
  safetyMarginPercentage: number
  /** Goal typed by the clinic. With zero the month is measured against the break-even point, plus the extra tried out. */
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

/** "$100" and "$65" read better in a sentence, and "$4.40" keeps its cents. */
export const withoutZeroCents = (amount: string) => amount.replace(/[.,]00(?!\d)/, '')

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
function countDays({ workDays, workedDays, remainingWorkDays }: BreakEvenNumbers, simulatedDays: number) {
  const share = workDays > 0 ? simulatedDays / workDays : 0
  const total = Math.round((workedDays + remainingWorkDays) * share)
  const worked = Math.min(total, Math.round(workedDays * share))
  return { worked, remaining: total - worked }
}

export function evaluateScenario(
  numbers: BreakEvenNumbers,
  currentRevenueCents: number,
  scenario: Scenario
) {
  const { manualTargetCents } = scenario
  const days = countDays(numbers, scenario.workDays)
  const result = EquilibriumCalculator.calculate(
    numbers.fixedCostsCents,
    scenario.variableCostPercentage,
    scenario.workDays,
    scenario.safetyMarginPercentage,
    manualTargetCents || undefined
  )
  const revenueGapCents = Math.max(0, result.monthlyTargetCents - currentRevenueCents)

  const isUnreachable = numbers.fixedCostsCents > 0 && result.contributionMargin <= 0
  const status: ScenarioStatus = isUnreachable
    ? 'unreachable'
    : result.monthlyTargetCents <= 0
      ? 'noCosts'
      : revenueGapCents > 0 ? 'pending' : 'reached'
  const targetSource = manualTargetCents > 0
    ? manualTargetCents >= result.breakEvenRevenueCents ? 'goal' as const : 'goalBelowBreakEven' as const
    : result.safetyMarginCents > 0 ? 'margin' as const : 'breakEven' as const

  return {
    ...result,
    revenueGapCents,
    /** What is missing to pay the costs of the month, whatever the goal is. */
    breakEvenGapCents: Math.max(0, result.breakEvenRevenueCents - currentRevenueCents),
    /** Goes over 100 when the month collected more than the target. */
    progressPercentage: result.monthlyTargetCents > 0
      ? (currentRevenueCents / result.monthlyTargetCents) * 100
      : 0,
    /** At the real pace. Null while nothing was collected, there is no pace yet. */
    daysToTarget: daysAtPace(revenueGapCents, currentRevenueCents, days.worked),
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
