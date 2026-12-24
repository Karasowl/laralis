/**
 * Share of the income that goes to materials. The break-even point divides the
 * fixed costs by what is left, so it has to describe the period on screen.
 */
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'
import { completedBilledRevenueCents, type RevenueTreatment } from './metrics'

/** Days measured when the period on screen is shorter. */
export const VARIABLE_COST_LOOKBACK_DAYS = 90

export interface VariableCostShare {
  /** 0 to 100 */
  percentage: number
  revenueCents: number
  variableCostCents: number
  /** Treatments behind the number. Zero means that there is nothing to measure. */
  sampleSize: number
}

/** Materials used by the completed treatments over the income that they left. */
export function calculateVariableCostShare(
  treatments: Array<RevenueTreatment & { variable_cost_cents?: number | null }>
): VariableCostShare {
  const completed = treatments.filter(treatment => treatment.status === 'completed')
  const revenueCents = completed.reduce(
    (sum, treatment) => sum + completedBilledRevenueCents(treatment),
    0
  )
  const variableCostCents = completed.reduce(
    (sum, treatment) => sum + Math.max(0, Number(treatment.variable_cost_cents) || 0),
    0
  )

  return {
    percentage: revenueCents > 0 ? Math.min(100, (variableCostCents / revenueCents) * 100) : 0,
    revenueCents,
    variableCostCents,
    sampleSize: revenueCents > 0 ? completed.length : 0,
  }
}

const isIsoDate = (value: string | null | undefined): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)

/**
 * Days to measure: at least 90, ending with the selected period and never after today.
 * Dates are YYYY-MM-DD and both ends are included.
 */
export function resolveVariableCostWindow(params: {
  today: string
  from?: string | null
  to?: string | null
}): { from: string; to: string; days: number } {
  const { today } = params
  const hasPeriod = isIsoDate(params.from) && isIsoDate(params.to)
    && params.from <= params.to && params.from <= today
  const to = hasPeriod && params.to! < today ? params.to! : today

  const start = parseLocalDate(to)
  start.setDate(start.getDate() - VARIABLE_COST_LOOKBACK_DAYS)
  const lookbackFrom = formatDateToISO(start)
  const from = hasPeriod && params.from! < lookbackFrom ? params.from! : lookbackFrom

  const days = Math.round((parseLocalDate(to).getTime() - parseLocalDate(from).getTime()) / 86_400_000)
  return { from, to, days: from === lookbackFrom ? VARIABLE_COST_LOOKBACK_DAYS : days + 1 }
}
