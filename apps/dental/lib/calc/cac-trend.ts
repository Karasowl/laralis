/**
 * Evolution of the cost to get a new patient inside a period.
 *
 * Money is spent one day and patients arrive on others, so the cost of a single day
 * means nothing. Each point is all the marketing spent since the period started
 * divided by all the patients who arrived until that day. The last one is the cost
 * of the whole period, the same number as the CAC card.
 */
import { findBucketKey, type TimeBucket } from './buckets'
import { calculateCAC } from './marketing'

export interface CacTrendPoint {
  /** Label of the period, the name that the chart expects. */
  month: string
  period: string
  cacCents: number
  /** Money and patients of this period alone. */
  expensesCents: number
  newPatients: number
}

export interface CacTrend {
  trend: CacTrendPoint[]
  summary: {
    currentCACCents: number
    averageCACCents: number
    lowestCACCents: number | null
    highestCACCents: number
  }
}

export function buildCacTrend(params: {
  buckets: TimeBucket[]
  /** Marketing expenses. The ones outside the buckets are ignored. */
  expenses: Array<{ expense_date?: string | null; amount_cents?: number | null }>
  /** Day (YYYY-MM-DD) of the first visit of each patient. */
  firstVisitDates: Iterable<string>
}): CacTrend {
  const { buckets } = params
  const totals = new Map(buckets.map(bucket => [bucket.key, { expensesCents: 0, newPatients: 0 }]))

  for (const expense of params.expenses) {
    const key = findBucketKey(buckets, String(expense.expense_date || '').slice(0, 10))
    if (key) totals.get(key)!.expensesCents += Number(expense.amount_cents) || 0
  }
  for (const date of Array.from(params.firstVisitDates)) {
    const key = findBucketKey(buckets, date)
    if (key) totals.get(key)!.newPatients += 1
  }

  let spentCents = 0
  let patients = 0
  const trend: CacTrendPoint[] = []
  for (const bucket of buckets) {
    const { expensesCents, newPatients } = totals.get(bucket.key)!
    spentCents += expensesCents
    patients += newPatients
    // Until the first patient arrives there is no cost per patient. It is not zero.
    if (patients === 0) continue
    trend.push({
      month: bucket.label,
      period: bucket.start,
      cacCents: calculateCAC(spentCents, patients),
      expensesCents,
      newPatients,
    })
  }

  const costs = trend.map(point => point.cacCents)
  const periodCacCents = calculateCAC(spentCents, patients)
  const positiveCosts = costs.filter(cost => cost > 0)
  return {
    trend,
    summary: {
      currentCACCents: periodCacCents,
      averageCACCents: periodCacCents,
      lowestCACCents: positiveCosts.length > 0 ? Math.min(...positiveCosts) : null,
      highestCACCents: Math.max(0, ...costs),
    },
  }
}
