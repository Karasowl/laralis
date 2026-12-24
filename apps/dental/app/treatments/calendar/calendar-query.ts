import { useCallback, useMemo } from 'react'
import { useSearchParams } from 'next/navigation'
import { isCalendarDate } from '@/lib/calendar/clinic-time'

/**
 * The view and the day on screen live in the address. Going back from an appointment or
 * reloading returns to the same place.
 */

export const VIEW_MODES = ['month', 'week', 'day'] as const

export type ViewMode = (typeof VIEW_MODES)[number]

export interface CalendarState {
  view: ViewMode
  /** YYYY-MM-DD, any day of the period on screen */
  date: string
}

export function readCalendarState(query: string, today: string): CalendarState {
  const params = new URLSearchParams(query)
  const date = params.get('date')

  return {
    view: VIEW_MODES.find((option) => option === params.get('view')) ?? 'month',
    date: isCalendarDate(date) ? date : today,
  }
}

/** The same address with the changes applied. The month and today are what opens without saying it */
export function writeCalendarState(query: string, changes: Partial<CalendarState>, today: string): string {
  const params = new URLSearchParams(query)
  const set = (key: string, value: string) => (value ? params.set(key, value) : params.delete(key))

  if (changes.view) set('view', changes.view === 'month' ? '' : changes.view)
  if (changes.date) set('date', changes.date === today ? '' : changes.date)

  return params.toString()
}

export function useCalendarState(today: string) {
  const query = useSearchParams()?.toString() ?? ''
  const state = useMemo(() => readCalendarState(query, today), [query, today])

  const update = useCallback((change: (current: CalendarState) => Partial<CalendarState>) => {
    // From the address itself: two quick taps on "next" move two periods, not one
    const current = window.location.search
    const next = writeCalendarState(current, change(readCalendarState(current, today)), today)
    window.history.replaceState(null, '', next ? `?${next}` : window.location.pathname)
  }, [today])

  return [state, update] as const
}
