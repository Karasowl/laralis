/**
 * Parts of a selected period that can be compared with what the clinic did.
 * Dates are YYYY-MM-DD at the clinic and both ends are included.
 */
import { formatDateToISO, parseLocalDate } from '@/lib/date-utils'

export interface Period {
  from: string
  to: string
}

interface ActivityContext {
  /** Today at the clinic. */
  today: string
  /** Day of the first treatment or expense of the clinic, or null without records. */
  firstRecord: string | null
}

/** "All time" starts here, long before the first record of any clinic. */
export const ALL_TIME_START = '2000-01-01'

const isCalendarDay = (date: string) => formatDateToISO(parseLocalDate(date)) === date

/**
 * First day with a record, without looking at the ones dated in the future, in a year
 * that was typed wrong, such as 0026, or in a day that does not exist.
 */
export function firstRecordDate(
  dates: Iterable<string | null | undefined>,
  today: string
): string | null {
  let first: string | null = null
  for (const value of Array.from(dates)) {
    const date = String(value || '').slice(0, 10)
    if (date >= ALL_TIME_START && date <= today && (!first || date < first) && isCalendarDay(date)) first = date
  }
  return first
}

/** First day with a treatment that was not cancelled, or with an expense. */
export function firstActivityDate(
  treatments: Array<{ treatment_date?: string | null; status?: string | null }>,
  expenses: Array<{ expense_date?: string | null }>,
  today: string
): string | null {
  return firstRecordDate([
    ...treatments.filter(row => row.status !== 'cancelled').map(row => row.treatment_date),
    ...expenses.map(row => row.expense_date),
  ], today)
}

/** "All time" begins with the first record. A period chosen by the person stays as it is. */
export function resolveAllTimeStart(from: string, { today, firstRecord }: ActivityContext): string {
  return from <= ALL_TIME_START ? firstRecord ?? today : from
}

function addDays(date: string, days: number): string {
  const day = parseLocalDate(date)
  day.setDate(day.getDate() + days)
  return formatDateToISO(day)
}

/** The day before a date (YYYY-MM-DD). */
export const dayBefore = (date: string) => addDays(date, -1)

/**
 * Days to divide an average by. The ones that have not come yet, and the ones before
 * the clinic had records, are not days without patients. Neither is today until the
 * first treatment is done: every average would fall each morning. The period comes back
 * empty (from after to) when nothing has passed yet, and `to` is always the last day
 * that did.
 */
export function elapsedDaysPeriod(
  period: Period,
  { today, firstRecord, workedToday = true }: ActivityContext & { workedToday?: boolean }
): Period {
  const lastPassed = workedToday ? today : dayBefore(today)
  const to = period.to < lastPassed ? period.to : lastPassed
  if (!firstRecord) return { from: addDays(to, 1), to }
  const from = firstRecord > period.from && firstRecord <= to ? firstRecord : period.from
  return { from, to }
}

/**
 * Months that must pay the planned costs: from the one of the first record to the
 * current one. Rent and salaries are paid by the month, so those two stay whole, also
 * in "all time", which ends today. The period comes back empty (from after to) when
 * none of its months counts.
 */
export function plannedCostsPeriod(period: Period, { today, firstRecord }: ActivityContext): Period {
  const now = parseLocalDate(today)
  const first = parseLocalDate(firstRecord ?? today)
  const firstMonthStart = formatDateToISO(new Date(first.getFullYear(), first.getMonth(), 1))
  const currentMonthEnd = formatDateToISO(new Date(now.getFullYear(), now.getMonth() + 1, 0))
  const isAllTime = period.from <= ALL_TIME_START && period.to >= today
  return {
    from: period.from < firstMonthStart ? firstMonthStart : period.from,
    to: isAllTime || period.to > currentMonthEnd ? currentMonthEnd : period.to,
  }
}

/** How much of their months some dates take: all of them, all until today, or only a part. */
export type MonthsCoverage = 'whole' | 'open' | 'partial'

/**
 * Whether some dates can say how the plan of their months went. The rent is paid once, so
 * spending less than the plan means nothing when a part of a month was left out.
 */
export function monthsCoverage({ from, to }: Period, today: string): MonthsCoverage {
  const end = parseLocalDate(to)
  const lastDay = formatDateToISO(new Date(end.getFullYear(), end.getMonth() + 1, 0))
  if (!from.endsWith('-01') || to < (lastDay < today ? lastDay : today)) return 'partial'
  return lastDay <= today ? 'whole' : 'open'
}

/**
 * Days that a profit pays the planned costs of. The ones to come have not earned anything
 * yet, so half a month does not carry the rent of the whole one.
 */
export function chargedCostsPeriod(period: Period, context: ActivityContext): Period {
  const { from, to } = plannedCostsPeriod(period, context)
  return { from, to: to > context.today ? context.today : to }
}
