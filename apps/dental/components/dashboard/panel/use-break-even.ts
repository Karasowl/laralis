import { useMemo, useState } from 'react'
import { buildBreakEven, type BreakEvenAnswers, type BreakEvenNumbers } from './break-even'
import type { PeriodRange } from './panel-period'
import { usePanelQuery } from './use-panel-query'
import type { RevenueAnswer } from './use-period-numbers'

export interface BreakEven {
  /** Null while it loads, when it failed and when nothing was asked. */
  answers: BreakEvenAnswers | null
  /** Goal that the clinic saved, in cents. Null while it has none. */
  goalCents: number | null
  setGoalCents: (goalCents: number | null) => void
  loading: boolean
  failed: boolean
  retry: () => void
  refresh: () => Promise<boolean>
}

interface BreakEvenOptions {
  /** Without this permission there are no working days nor goal to read, which is not an error. */
  canSeeSettings: boolean
}

/**
 * What the break-even point of a period needs. It waits for every answer, because with
 * one of them missing the goal would come out wrong instead of not coming out.
 */
export function useBreakEven(
  clinicId: string | null,
  range: PeriodRange,
  { canSeeSettings }: BreakEvenOptions
): BreakEven {
  const { from, to } = range
  const address = (path: string, extra = '') => (clinicId ? `/api/${path}?clinicId=${clinicId}${extra}` : null)
  const options = { autoRefresh: true }

  // The route sends 50 costs unless it is asked for more, and all of them have to be covered
  const fixedCosts = usePanelQuery<BreakEvenAnswers['fixedCosts']>(address('fixed-costs', '&limit=1000'), options)
  const assets = usePanelQuery<BreakEvenAnswers['assets']>(address('assets/summary'), options)
  const time = usePanelQuery<BreakEvenAnswers['time']>(canSeeSettings ? address('settings/time') : null, options)
  const variableCost = usePanelQuery<BreakEvenAnswers['variableCost']>(
    address('equilibrium/variable-cost', `&from=${from}&to=${to}`),
    options
  )
  const queries = [fixedCosts, assets, time, variableCost]

  const answers = useMemo(() => {
    if (!fixedCosts.data || !assets.data || !variableCost.data) return null
    if (canSeeSettings && !time.data) return null
    return {
      fixedCosts: fixedCosts.data,
      assets: assets.data,
      time: time.data ?? { data: null },
      variableCost: variableCost.data,
    }
  }, [fixedCosts.data, assets.data, time.data, variableCost.data, canSeeSettings])

  // What was just saved on this screen, until the server sends it back
  const [saved, setSaved] = useState<{ goalCents: number | null; over: unknown } | null>(null)
  const isWaitingForSaved = saved !== null && saved.over === time.data

  return {
    answers,
    goalCents: isWaitingForSaved ? saved.goalCents : time.data?.data?.monthly_goal_cents ?? null,
    setGoalCents: (goalCents) => setSaved({ goalCents, over: time.data }),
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
    () => answers && buildBreakEven(answers, { from, to }, new Date(), income?.data),
    [answers, from, to, income]
  )
}
