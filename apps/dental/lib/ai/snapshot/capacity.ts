/** Share of the working time spent on completed treatments, as in the panel's advanced tab. Pure function. */
import { hasUnchosenWeek } from '@/app/api/settings/time/time-settings-record'
import {
  calculateWorkingDaysInRange,
  estimateConfiguredWorkingDaysInRange,
  getEffectivePattern,
  type WorkingDaysConfig,
} from '@/lib/calc/dates'
import { parseLocalDate } from '@/lib/date-utils'
import { inRange, type DateRange } from './period-totals'
import { dayOf, round2, type Row } from './rows'
import { clinicSchedule } from './service-costs'

export interface Capacity {
  used_minutes: number
  available_minutes: number
  used_pct: number
}

/** undefined until the clinic saves its schedule */
export function capacityIn(range: DateRange, treatments: Row[], settings: Row | null): Capacity | undefined {
  const schedule = clinicSchedule(settings)
  if (!schedule || schedule.hours_per_day <= 0) return undefined
  const from = parseLocalDate(range.from)
  const to = parseLocalDate(range.to)
  const config = settings?.working_days_config as WorkingDaysConfig | null | undefined
  const { workingDays } = config && !hasUnchosenWeek(settings)
    ? calculateWorkingDaysInRange(from, to, getEffectivePattern(config))
    : estimateConfiguredWorkingDaysInRange(from, to, schedule.work_days)
  const available = Math.max(1, workingDays) * schedule.hours_per_day * 60
  const used = treatments
    .filter((row) => row.status === 'completed' && inRange(dayOf(row.treatment_date), range))
    .reduce((total, row) => total + (Number(row.minutes ?? row.duration_minutes) || 0), 0)
  return { used_minutes: used, available_minutes: available, used_pct: round2(Math.min(1, used / available) * 100) }
}
