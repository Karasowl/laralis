import { isRealDay } from '@/lib/zod'

/** "marzo de 2027" for a day or a month of the calendar. What cannot be read stays as it came */
export function monthName(date: string, locale: string): string {
  const month = date.slice(0, 7)
  if (!isRealDay(`${month}-01`)) return date
  // In UTC, or the first of the month would be the one before
  return new Intl.DateTimeFormat(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(new Date(`${month}-01`))
}
