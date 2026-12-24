import { CLINIC_TIME_ZONE } from '@/lib/ai/data-tools/values'

/** Today in the clinic. Its evening is already tomorrow in UTC */
export const clinicToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: CLINIC_TIME_ZONE }).format(new Date())

/**
 * Days whose plan can be compared with those expenses. Without a first day it begins with the month of
 * the first expense, and without a last one it ends today, or later if there is an expense for a next day.
 * The app used to store a year typed as 26 as 0026, and those expenses do not say where the plan begins.
 */
export function planPeriod(expenseDates: string[], startDate: string | null, endDate: string | null) {
  const days = expenseDates.filter((day) => /^20\d\d-/.test(day)).sort()
  const latest = [clinicToday(), startDate ?? '', days[days.length - 1] ?? ''].sort()[2]
  const to = endDate || latest
  return { from: startDate || `${(days[0] ?? to).slice(0, 7)}-01`, to }
}
