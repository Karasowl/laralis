import {
  format,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  startOfYear,
  endOfYear,
  subDays,
  subWeeks,
  subMonths,
  isValid,
  parseISO,
} from 'date-fns'
import { es, enUS } from 'date-fns/locale'
import { clinicToday } from '@/lib/date-utils'

export type DatePreset =
  | 'today'
  | 'yesterday'
  | 'last7days'
  | 'last30days'
  | 'last90days'
  | 'thisWeek'
  | 'lastWeek'
  | 'thisMonth'
  | 'lastMonth'
  | 'thisYear'
  | 'allTime'
  | 'custom'

export interface DateRange {
  from: string // ISO date string YYYY-MM-DD
  to: string   // ISO date string YYYY-MM-DD
}

// Helper to format date to ISO string
export function toISODate(date: Date): string {
  return format(date, 'yyyy-MM-dd')
}

// Helper to parse ISO date string to Date
export function fromISODate(str: string): Date | null {
  if (!str) return null
  const date = parseISO(str)
  return isValid(date) ? date : null
}

// Get preset date range
export function getPresetRange(preset: DatePreset): DateRange {
  const today = clinicToday()

  switch (preset) {
    case 'today':
      return { from: toISODate(today), to: toISODate(today) }

    case 'yesterday':
      const yesterday = subDays(today, 1)
      return { from: toISODate(yesterday), to: toISODate(yesterday) }

    case 'last7days':
      return { from: toISODate(subDays(today, 6)), to: toISODate(today) }

    case 'last30days':
      return { from: toISODate(subDays(today, 29)), to: toISODate(today) }

    case 'last90days':
      return { from: toISODate(subDays(today, 89)), to: toISODate(today) }

    case 'thisWeek':
      return {
        from: toISODate(startOfWeek(today, { weekStartsOn: 1 })),
        to: toISODate(endOfWeek(today, { weekStartsOn: 1 })),
      }

    case 'lastWeek':
      const lastWeekStart = startOfWeek(subWeeks(today, 1), { weekStartsOn: 1 })
      const lastWeekEnd = endOfWeek(subWeeks(today, 1), { weekStartsOn: 1 })
      return { from: toISODate(lastWeekStart), to: toISODate(lastWeekEnd) }

    case 'thisMonth':
      return {
        from: toISODate(startOfMonth(today)),
        to: toISODate(endOfMonth(today)),
      }

    case 'lastMonth':
      const lastMonthStart = startOfMonth(subMonths(today, 1))
      const lastMonthEnd = endOfMonth(subMonths(today, 1))
      return { from: toISODate(lastMonthStart), to: toISODate(lastMonthEnd) }

    case 'thisYear':
      // Until December, like "this month" goes until its last day: what is already scheduled counts
      return {
        from: toISODate(startOfYear(today)),
        to: toISODate(endOfYear(today)),
      }

    // No limits at all: with dates it left out old records and future appointments
    case 'allTime':
    case 'custom':
    default:
      return { from: '', to: '' }
  }
}

// Detect which preset matches current range
export function detectPreset(range: DateRange): DatePreset {
  if (!range.from && !range.to) return 'allTime'
  // How the dashboard writes "all time"
  if (range.from === '2020-01-01' && range.to === toISODate(clinicToday())) return 'allTime'

  // On the last day of the week, the month or the year both names are true, and the calendar one is what people say
  const presets: DatePreset[] = [
    'today',
    'yesterday',
    'thisWeek',
    'lastWeek',
    'thisMonth',
    'lastMonth',
    'thisYear',
    'last7days',
    'last30days',
    'last90days',
  ]

  for (const preset of presets) {
    const presetRange = getPresetRange(preset)
    if (presetRange.from === range.from && presetRange.to === range.to) {
      return preset
    }
  }

  return 'custom'
}

/** "15 dic 2026 - 10 ene 2027", without repeating the year when it is the same. */
export function formatRange(range: DateRange, locale: 'es' | 'en'): string {
  const options = { locale: locale === 'es' ? es : enUS }
  const from = fromISODate(range.from)
  const to = fromISODate(range.to)
  if (!from || !to) return ''
  if (range.from === range.to) return format(from, 'dd MMM yyyy', options)
  const first = from.getFullYear() === to.getFullYear() ? 'dd MMM' : 'dd MMM yyyy'
  return `${format(from, first, options)} - ${format(to, 'dd MMM yyyy', options)}`
}
