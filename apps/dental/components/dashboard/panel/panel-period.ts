import { clinicToday } from '@/lib/date-utils'
import type { DatePeriod } from '@/hooks/use-date-filter'
import type { DatePreset } from '@/components/ui/smart-filters'

export interface PeriodRange {
  from: string
  to: string
  /** "All time" begins long before the clinic did, so its first days say nothing. */
  allTime?: true
}

export type PeriodSelection =
  | { action: 'keep' }
  | { action: 'period'; period: Exclude<DatePeriod, 'custom'> }
  | { action: 'custom'; range: PeriodRange }

/**
 * Presets whose range is exactly the one useDateFilter builds for the same name.
 * Any other preset (last 7, 30 or 90 days, this year...) must travel as a custom
 * range, otherwise the panel shows different days than the ones chosen.
 */
const EXACT_PERIODS: Partial<Record<DatePreset, Exclude<DatePeriod, 'custom'>>> = {
  today: 'today',
  thisWeek: 'week',
  thisMonth: 'month',
  allTime: 'allTime',
}

/** The dates that the picker calls "all time", whatever the routes are asked for. */
export const allTimeInPicker = (now: Date = clinicToday()): PeriodRange => ({ from: '2020-01-01', to: toIso(now) })

/** Decides what a change in the period picker means for the panel. `isReset` comes with "clear all". */
export function resolvePeriodSelection(
  incoming: Partial<PeriodRange> | undefined,
  current: PeriodRange,
  detectPreset: (range: PeriodRange) => DatePreset,
  isReset: boolean
): PeriodSelection {
  if (!incoming) return { action: 'keep' }

  const range = { from: incoming.from || '', to: incoming.to || '' }

  // A period without limits is all time, unless every filter goes back to how the panel opens
  if (!range.from && !range.to) return { action: 'period', period: isReset ? 'month' : 'allTime' }
  if (!range.from || !range.to) return { action: 'keep' }
  if (range.from === current.from && range.to === current.to) return { action: 'keep' }

  const period = EXACT_PERIODS[detectPreset(range)]
  return period ? { action: 'period', period } : { action: 'custom', range }
}

export type PeriodLabel = 'today' | 'week' | 'month' | 'year' | 'period'

/** Which wording the cards use ("Ingresos del mes", "Ingresos del periodo"...). */
export function periodLabelFor(preset: DatePreset): PeriodLabel {
  switch (preset) {
    case 'today': return 'today'
    case 'thisWeek': return 'week'
    case 'thisMonth': return 'month'
    case 'thisYear': return 'year'
    default: return 'period'
  }
}

function toIso(date: Date): string {
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${date.getFullYear()}-${month}-${day}`
}

/** Whole month in the time zone of the person, not in the one of the server. */
export function currentMonthRange(now: Date = clinicToday()): PeriodRange {
  return {
    from: toIso(new Date(now.getFullYear(), now.getMonth(), 1)),
    to: toIso(new Date(now.getFullYear(), now.getMonth() + 1, 0)),
  }
}

/**
 * People are counted until today: the appointments already booked for the coming
 * days have not brought anybody yet. A period that has not started stays as it is.
 */
export function untilToday(range: PeriodRange, now: Date = clinicToday()): PeriodRange {
  const today = toIso(now)
  return range.from <= today && range.to > today ? { from: range.from, to: today } : range
}

export function isCurrentCalendarMonth(range: PeriodRange, now: Date = clinicToday()): boolean {
  const month = currentMonthRange(now)
  return range.from === month.from && range.to === month.to
}

/** Nothing of the period has happened yet, so there is nothing to compare. */
export function isUpcomingPeriod(range: PeriodRange, now: Date = clinicToday()): boolean {
  return range.from > toIso(now)
}

/**
 * A finished period has no days left to plan for. The ones that end today, such
 * as the last 30 days, look back too: their whole gap does not fit in one day.
 */
export function isFinishedPeriod(range: PeriodRange, now: Date = clinicToday()): boolean {
  const today = toIso(now)
  return Boolean(range.to) && (range.to < today || (range.to === today && range.from < today))
}
