import { hasOverlaps, type CalendarDay } from '../appointments'

/** Red wins over today, whose number is already marked */
export function getDayTone(day: CalendarDay): string | undefined {
  if (hasOverlaps(day)) return 'border-red-300 bg-red-50/50 dark:border-red-800 dark:bg-red-900/20'
  if (day.isToday) return 'border-primary bg-primary/5'
}
