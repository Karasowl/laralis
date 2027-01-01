import type { GoalSaved } from '@/lib/calc/profit-goal'
import { useMemo, useState } from 'react'
import { clinicToday } from '@/lib/date-utils'
import { buildBreakEven, type BreakEvenAnswers, type BreakEvenNumbers } from './break-even'
import type { PeriodRange } from './panel-period'
import { usePanelQuery } from './use-panel-query'
import type { RevenueAnswer } from './use-period-numbers'

export interface BreakEven {
  /** Null while it loads, when it failed and when nothing was asked. */
  answers: BreakEvenAnswers | null
  /** Goal that the clinic saved, in cents. Null while it has none. */
  goalCents: number | null
  setGoalCents: GoalSaved
  loading: boolean
  failed: boolean
  retry: () => void
  refresh: () => Promise<boolean>
}

/**
 * What the break-even point of a period needs. It waits for every answer, because with
 * one of them missing the goal would come out wrong instead of not coming out.
 */
export function useBreakEven(clinicId: string | null, range: PeriodRange): BreakEven {
  const { from, to } = range
  const address = (path: string, extra = '') => (clinicId ? `/api/${path}?clinicId=${clinicId}${extra}` : null)
  const options = { autoRefresh: true }

  // The route sends 50 costs unless it is asked for more, and all of them have to be covered
  const fixedCosts = usePanelQuery<BreakEvenAnswers['fixedCosts']>(address('fixed-costs', '&limit=1000'), options)
  const assets = usePanelQuery<BreakEvenAnswers['assets']>(address('assets/summary'), options)
  // Only the work days and the goal: whoever sees this may not be allowed to see the rest of the settings
  const time = usePanelQuery<BreakEvenAnswers['time']>(address('settings/time', '&only=goal'), options)
  const variableCost = usePanelQuery<BreakEvenAnswers['variableCost']>(
    address('equilibrium/variable-cost', `&from=${from}&to=${to}`),
    options
  )
  const queries = [fixedCosts, assets, time, variableCost]

  const answers = useMemo(() => {
    if (!fixedCosts.data || !assets.data || !time.data || !variableCost.data) return null
    return {
      fixedCosts: fixedCosts.data,
      assets: assets.data,
      time: time.data,
      variableCost: variableCost.data,
    }
  }, [fixedCosts.data, assets.data, time.data, variableCost.data])

  // Keep the saved choice until the next reply for this clinic.
  const [saved, setSaved] = useState<{
    goalCents: number | null
    profitCents: number | null
    over: typeof time.data
  } | null>(null)
  const current = useMemo(() => {
    if (!answers || !saved || saved.over !== answers.time) return answers
    return {
      ...answers,
      time: { data: {
        ...answers.time.data,
        monthly_goal_cents: saved.goalCents,
        monthly_profit_goal_cents: saved.profitCents,
      } },
    }
  }, [answers, saved])

  return {
    answers: current,
    goalCents: current?.time.data?.monthly_goal_cents ?? null,
    setGoalCents: (goalCents, profitCents = null) => setSaved({ goalCents, profitCents, over: time.data }),
    loading: queries.some((query) => query.loading),
    failed: queries.some((query) => query.failed),
    retry: () => queries.filter((query) => query.failed).forEach((query) => query.retry()),
    refresh: async () => (await Promise.all(queries.map((query) => query.refresh()))).every(Boolean),
  }
}

/** Break-even point of a period. The income says which of its days the clinic was open. */
export function useBreakEvenNumbers(
  answers: BreakEvenAnswers | null,
  { from, to }: PeriodRange,
  income: RevenueAnswer | null
): BreakEvenNumbers | null {
  return useMemo(
    () => answers && buildBreakEven(answers, { from, to }, clinicToday(), income?.data),
    [answers, from, to, income]
  )
}
