import { toClinicDateISO } from '@/lib/date-utils'
import { isRealDay } from '@/lib/zod'

interface SpentDates {
  start_date?: string
  end_date?: string
}

/** Name of the text that says from when to when the total is, with its days already written */
export function spentPeriod(
  { start_date: start, end_date: end }: SpentDates,
  locale: string,
  today: string = toClinicDateISO()
): { key: string; days: { from: string; to: string } } {
  const year = (date: string) => date.slice(0, 4)
  // The year is only needed when it is not this one, or when each day has its own
  const withYear = (date: string) => year(date) !== year(today) || Boolean(start && end && year(start) !== year(end))
  const write = (date = '') => (isRealDay(date)
    ? new Intl.DateTimeFormat(locale, {
        day: 'numeric', month: 'long', year: withYear(date) ? 'numeric' : undefined, timeZone: 'UTC',
      }).format(new Date(date))
    : date)

  if (!start && !end) return { key: 'always', days: { from: '', to: '' } }
  if (start && start === end) return { key: 'oneDay', days: { from: write(start), to: '' } }
  const key = start && end ? 'between' : start ? 'since' : 'until'
  // "del 1 al 31 de marzo". English repeats the month
  const sameMonth = locale === 'es' && key === 'between' && isRealDay(start!) && start!.slice(0, 7) === end!.slice(0, 7)
  return { key, days: { from: sameMonth ? String(Number(start!.slice(8, 10))) : write(start), to: write(end) } }
}
