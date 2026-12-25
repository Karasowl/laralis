/**
 * Days that the clinic worked in a period. The panel and Lara divide by the same ones, or the
 * used capacity of a month would be one number on the screen and another one in the chat.
 */
import { parseLocalDate } from '@/lib/date-utils'
import {
  calculateWorkingDaysInRange,
  estimateConfiguredWorkingDaysInRange,
  getEffectivePattern,
} from './dates'
import type { Period } from './period'
import type { WorkSchedule } from './time-settings'

/** Working days a month of a clinic that has not said how many it opens. */
const DEFAULT_WORK_DAYS = 20

/** A clinic can work more days than its schedule says, and they were days of work. */
export function countWorkDays(
  { from, to }: Period,
  workedDates: string[],
  schedule: WorkSchedule | null
): number {
  const [start, end] = [parseLocalDate(from), parseLocalDate(to)]
  const scheduled = schedule?.weekdays
    ? calculateWorkingDaysInRange(start, end, getEffectivePattern(schedule.weekdays))
    : estimateConfiguredWorkingDaysInRange(start, end, schedule?.workDaysPerMonth || DEFAULT_WORK_DAYS)
  return Math.max(1, scheduled.workingDays, new Set(workedDates).size)
}
