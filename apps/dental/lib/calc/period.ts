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

/**
 * First day with a record, without looking at the ones dated in the future or in a year
 * that was typed wrong, such as 0026.
 */
export function firstRecordDate(
  dates: Iterable<string | null | undefined>,
  today: string
): string | null {
  let first: string | null = null
  for (const value of Array.from(dates)) {
    const date = String(value || '').slice(0, 10)
    if (date >= ALL_TIME_START && date <= today && (!first || date < first)) first = date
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

/** The day before a date (YYYY-MM-DD). */
export function dayBefore(date: string): string {
  const day = parseLocalDate(date)
  day.setDate(day.getDate() - 1)
  return formatDateToISO(day)
}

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
  const isRunning = period.from <= today && period.to >= today
  const to = isRunning ? (workedToday ? today : dayBefore(today)) : period.to
  if (!firstRecord && isRunning) return { from: today, to }
  const from = firstRecord && firstRecord > period.from && firstRecord <= to ? firstRecord : period.from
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
