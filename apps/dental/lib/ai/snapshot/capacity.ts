/** Share of the productive time spent on completed treatments, as in the panel's advanced tab. Pure function. */
import { productiveMinutesPerDay } from '@/lib/calc/capacity'
import { countCompletedVisitsInRange } from '@/lib/calc/patient-metrics'
import { elapsedDaysPeriod, firstRecordDate } from '@/lib/calc/period'
import { readWorkSchedule } from '@/lib/calc/time-settings'
import { treatmentMinutes } from '@/lib/calc/treatment-cost'
import { countWorkDays } from '@/lib/calc/work-days'
import { inRange, type DateRange } from './period-totals'
import { dayOf, round2, type Row } from './rows'

export interface Capacity {
  used_minutes: number
  available_minutes: number
  used_pct: number
  /** Work days that went by */
  work_days: number
  /** Each day that each patient came. Over the work days they are the patients per day of the panel */
  visits: number
}

/** undefined until the clinic saves its schedule. The days that have not come yet are not free time */
export function capacityIn(
  range: DateRange,
  treatments: Row[],
  settings: Row | null,
  today: string
): Capacity | undefined {
  const schedule = readWorkSchedule(settings)
  const perDay = productiveMinutesPerDay(schedule)
  if (perDay <= 0) return undefined
  const completed = treatments.filter((row) => row.status === 'completed')
  const dates = completed.map((row) => dayOf(row.treatment_date))
  const passed = elapsedDaysPeriod(range, {
    today,
    firstRecord: firstRecordDate(dates, today),
    workedToday: dates.includes(today),
  })
  const days = countWorkDays(passed, dates.filter((date) => inRange(date, range)), schedule)
  const available = days * perDay
  const used = completed
    .filter((row) => inRange(dayOf(row.treatment_date), range))
    .reduce((total, row) => total + treatmentMinutes(row), 0)
  return {
    used_minutes: used,
    available_minutes: Math.round(available),
    used_pct: round2(Math.min(1, used / available) * 100),
    work_days: days,
    visits: countCompletedVisitsInRange(completed, range.from, range.to),
  }
}
