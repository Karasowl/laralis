/**
 * Revenue prediction calculations using linear regression
 * @module lib/calc/predictions
 */

export interface MonthlyRevenue {
  month: string // YYYY-MM format
  revenue: number // in cents
}

export interface LinearTrend {
  slope: number
  intercept: number
  direction: 'up' | 'down' | 'stable'
}

export interface RevenuePrediction {
  nextMonth: number // cents
  nextQuarter: number // cents
  yearEnd: number // cents
  confidence: number // 0-100
  trend: LinearTrend
  monthsOfData: number
}

/**
 * Group treatments by month and sum revenue
 */
export function groupByMonth(
  data: Array<{ price_cents: number; treatment_date: string }>
): MonthlyRevenue[] {
  const monthMap = new Map<string, number>()

  data.forEach((item) => {
    const month = item.treatment_date.slice(0, 7) // YYYY-MM
    const current = monthMap.get(month) || 0
    monthMap.set(month, current + item.price_cents)
  })

  // Sort by month
  return Array.from(monthMap.entries())
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, revenue]) => ({ month, revenue }))
}

/** Adds the months without income between the first and the last one, as zeros. */
function fillMissingMonths(data: MonthlyRevenue[]): MonthlyRevenue[] {
  const filled: MonthlyRevenue[] = []
  for (const item of [...data].reverse()) {
    while (filled.length > 0 && previousMonthKey(filled[0].month) > item.month) {
      filled.unshift({ month: previousMonthKey(filled[0].month), revenue: 0 })
    }
    filled.unshift(item)
  }
  return filled
}

const MAX_FORECAST_MONTHS = 12

export interface ForecastBase {
  /** Income of each complete month, oldest first. A month without income is a zero. */
  completeMonths: MonthlyRevenue[]
  monthsWithIncome: number
  /** Income so far of the month in progress. It is never compared with a whole month. */
  runningMonthRevenue: number
  /** Income of this calendar year before the month in progress. */
  currentYearRevenue: number
}

function previousMonthKey(month: string): string {
  const [year, number] = month.split('-').map(Number)
  return number === 1 ? `${year - 1}-12` : `${year}-${String(number - 1).padStart(2, '0')}`
}

/** Opening after this day leaves less than half a month, which is not a month. */
const LAST_OPENING_DAY_OF_A_MONTH = 15

/** Tells if a clinic opened (YYYY-MM-DD) when more than half of that month had passed. */
export const openedLate = (firstDay: string | undefined) =>
  Number(firstDay?.slice(8, 10)) > LAST_OPENING_DAY_OF_A_MONTH

/**
 * Prepares the income history for a forecast made today (YYYY-MM-DD at the clinic):
 * up to twelve complete months, with the month in progress kept apart. The month in
 * which the clinic opened only counts when it opened in its first half.
 */
export function buildForecastBase(
  data: Array<{ price_cents: number; treatment_date: string }>,
  today: string
): ForecastBase {
  const revenueByMonth = new Map(groupByMonth(data).map(item => [item.month, item.revenue]))
  const runningMonth = today.slice(0, 7)
  const firstDay = data.map(item => item.treatment_date.slice(0, 10)).sort()[0]
  const openingMonth = firstDay?.slice(0, 7)

  const completeMonths: MonthlyRevenue[] = []
  let month = previousMonthKey(runningMonth)
  while (openingMonth && month >= openingMonth && completeMonths.length < MAX_FORECAST_MONTHS) {
    if (month === openingMonth && openedLate(firstDay)) break
    completeMonths.unshift({ month, revenue: revenueByMonth.get(month) || 0 })
    month = previousMonthKey(month)
  }
  while (completeMonths.length > 0 && completeMonths[0].revenue === 0) completeMonths.shift()

  return {
    completeMonths,
    monthsWithIncome: completeMonths.filter(item => item.revenue > 0).length,
    runningMonthRevenue: revenueByMonth.get(runningMonth) || 0,
    currentYearRevenue: Array.from(revenueByMonth.entries())
      .filter(([item]) => item.slice(0, 4) === runningMonth.slice(0, 4) && item < runningMonth)
      .reduce((sum, [, revenue]) => sum + revenue, 0),
  }
}

/**
 * Calculate linear trend using least squares regression
 * Returns slope (change per month) and intercept
 */
export function calculateLinearTrend(data: MonthlyRevenue[]): LinearTrend {
  const n = data.length

  // Not enough data for regression
  if (n < 2) {
    const lastValue = data[n - 1]?.revenue || 0
    return {
      slope: 0,
      intercept: lastValue,
      direction: 'stable',
    }
  }

  // Least squares regression: y = mx + b
  let sumX = 0
  let sumY = 0
  let sumXY = 0
  let sumX2 = 0

  data.forEach((d, i) => {
    sumX += i
    sumY += d.revenue
    sumXY += i * d.revenue
    sumX2 += i * i
  })

  const denominator = n * sumX2 - sumX * sumX

  // Avoid division by zero
  if (denominator === 0) {
    return {
      slope: 0,
      intercept: sumY / n,
      direction: 'stable',
    }
  }

  const slope = (n * sumXY - sumX * sumY) / denominator
  const intercept = (sumY - slope * sumX) / n

  // Determine direction based on slope magnitude (10000 cents = $100)
  // If monthly change is > $100, it's significant
  let direction: 'up' | 'down' | 'stable' = 'stable'
  if (slope > 10000) direction = 'up'
  else if (slope < -10000) direction = 'down'

  return { slope, intercept, direction }
}

/**
 * Project revenue for a specific month index based on trend
 */
export function projectRevenue(
  trend: LinearTrend,
  currentMonthIndex: number,
  monthsAhead: number
): number {
  const projected = trend.intercept + trend.slope * (currentMonthIndex + monthsAhead)
  return Math.max(0, Math.round(projected))
}

/**
 * Project revenue of the months left in the year after the last month with data.
 * After December those are the twelve months of the new year.
 */
export function projectToYearEnd(
  trend: LinearTrend,
  currentMonthIndex: number,
  currentMonth: number // 1-12
): number {
  const monthsRemaining = currentMonth >= 12 ? 12 : 12 - currentMonth

  // Sum projections for each remaining month
  let total = 0
  for (let i = 1; i <= monthsRemaining; i++) {
    total += projectRevenue(trend, currentMonthIndex, i)
  }
  return total
}

/** Days of a month (YYYY-MM) that are not Sunday: 24 in February, up to 27 in October. */
function openDaysOfMonth(month: string): number {
  const [year, number] = month.split('-').map(Number)
  const days = new Date(year, number, 0).getDate()
  return Array.from({ length: days }, (_, index) => new Date(year, number - 1, index + 1).getDay())
    .filter(weekday => weekday !== 0).length
}

const MIN_TREND_CHANGE = 0.1

/**
 * Whether the last month earned more or less than the one before, for each day it could
 * open. The months with more days are not a rise.
 */
export function monthlyTrend(data: MonthlyRevenue[]): 'increasing' | 'decreasing' | 'stable' {
  if (data.length < 2) return 'stable'
  const [previous, latest] = data.slice(-2).map(item => item.revenue / openDaysOfMonth(item.month))
  if (latest > previous * (1 + MIN_TREND_CHANGE)) return 'increasing'
  return latest < previous * (1 - MIN_TREND_CHANGE) ? 'decreasing' : 'stable'
}

/** How far a usual month is from the average one, in cents. */
export function monthlyDeviation(data: MonthlyRevenue[]): number {
  if (data.length < 2) return 0
  const avg = data.reduce((sum, d) => sum + d.revenue, 0) / data.length
  const variance = data.reduce((sum, d) => sum + Math.pow(d.revenue - avg, 2), 0) / (data.length - 1)
  return Math.sqrt(variance)
}

/**
 * Calculate confidence score based on data variance
 * Lower variance = higher confidence
 */
export function calculateConfidence(data: MonthlyRevenue[]): number {
  const n = data.length

  // Very low confidence with insufficient data
  if (n < 3) return 30
  if (n < 6) return 50

  // Calculate coefficient of variation (CV)
  const avg = data.reduce((sum, d) => sum + d.revenue, 0) / n

  // Avoid division by zero
  if (avg === 0) return 30

  const variance = data.reduce((sum, d) => sum + Math.pow(d.revenue - avg, 2), 0) / n
  const stdDev = Math.sqrt(variance)
  const cv = stdDev / avg // Coefficient of variation

  // Map CV to confidence score
  // Lower CV = more consistent data = higher confidence
  if (cv < 0.1) return 90 // Very consistent
  if (cv < 0.2) return 80
  if (cv < 0.3) return 70
  if (cv < 0.4) return 60
  if (cv < 0.5) return 50
  return 40 // High variance
}

/**
 * Generate complete revenue prediction
 */
export function generatePrediction(
  treatments: Array<{ price_cents: number; treatment_date: string }>
): RevenuePrediction | null {
  if (!treatments || treatments.length === 0) {
    return null
  }

  const monthlyData = fillMissingMonths(groupByMonth(treatments))

  if (monthlyData.length === 0) {
    return null
  }

  const trend = calculateLinearTrend(monthlyData)
  const currentMonthIndex = monthlyData.length - 1
  const currentMonth = Number(monthlyData[currentMonthIndex].month.slice(5, 7)) // 1-12

  return {
    nextMonth: projectRevenue(trend, currentMonthIndex, 1),
    nextQuarter: projectRevenue(trend, currentMonthIndex, 1) +
                 projectRevenue(trend, currentMonthIndex, 2) +
                 projectRevenue(trend, currentMonthIndex, 3),
    yearEnd: projectToYearEnd(trend, currentMonthIndex, currentMonth),
    confidence: calculateConfidence(monthlyData),
    trend,
    monthsOfData: monthlyData.length,
  }
}
