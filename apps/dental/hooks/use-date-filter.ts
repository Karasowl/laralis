'use client'

import { useEffect, useMemo, useState } from 'react'
import { getPreviousPeriodRange, getSamePeriodLastYear } from '@/lib/calc/metrics'
import { ALL_TIME_START } from '@/lib/calc/period'
import { parseLocalDate, toClinicDateISO } from '@/lib/date-utils'

// Types moved here to avoid circular dependency with DateFilterBar
export type DatePeriod = 'today' | 'week' | 'month' | 'quarter' | 'year' | 'allTime' | 'custom'
export type Granularity = 'day' | 'week' | 'month'
export type ComparisonPeriod = 'none' | 'previous' | 'last-year'

interface DateRange {
  from: string
  to: string
}

interface UseDateFilterReturn {
  period: DatePeriod
  granularity: Granularity
  comparison: ComparisonPeriod
  customRange: DateRange
  currentRange: DateRange
  previousRange?: DateRange
  setPeriod: (period: DatePeriod) => void
  setGranularity: (granularity: Granularity) => void
  setComparison: (comparison: ComparisonPeriod) => void
  setCustomRange: (range: DateRange) => void
}

/** Today at the clinic. It changes at midnight, also with the page open since yesterday. */
function useClinicToday(): string {
  const [today, setToday] = useState(() => toClinicDateISO())
  useEffect(() => {
    const update = () => setToday(toClinicDateISO())
    const interval = setInterval(update, 60_000)
    document.addEventListener('visibilitychange', update)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', update)
    }
  }, [])
  return today
}

export function useDateFilter(): UseDateFilterReturn {
  const today = useClinicToday()
  const [period, setPeriod] = useState<DatePeriod>('month')
  const [granularity, setGranularity] = useState<Granularity>('day')
  const [comparison, setComparison] = useState<ComparisonPeriod>('none')
  const [customRange, setCustomRange] = useState<DateRange>({
    from: '',
    to: ''
  })

  // Calculate current range based on period
  const currentRange = useMemo((): DateRange => {
    const now = parseLocalDate(today)
    const year = now.getFullYear()
    const month = now.getMonth()
    const day = now.getDate()

    // Handle custom period, preserving partial selections as single-day ranges
    if (period === 'custom') {
      if (customRange.from && customRange.to) {
        return customRange
      }
      if (customRange.from) {
        return {
          from: customRange.from,
          to: customRange.from
        }
      }
      if (customRange.to) {
        return {
          from: customRange.to,
          to: customRange.to
        }
      }
      // If empty, fallback to current month
      const firstDay = new Date(year, month, 1)
      const lastDay = new Date(year, month + 1, 0)
      return {
        from: formatDate(firstDay),
        to: formatDate(lastDay)
      }
    }

    switch (period) {
      case 'today': {
        return { from: today, to: today }
      }

      case 'week': {
        const dayOfWeek = now.getDay()
        const monday = new Date(year, month, day - dayOfWeek + (dayOfWeek === 0 ? -6 : 1))
        const sunday = new Date(monday)
        sunday.setDate(monday.getDate() + 6)

        return {
          from: formatDate(monday),
          to: formatDate(sunday)
        }
      }

      case 'month': {
        const firstDay = new Date(year, month, 1)
        const lastDay = new Date(year, month + 1, 0)

        return {
          from: formatDate(firstDay),
          to: formatDate(lastDay)
        }
      }

      case 'quarter': {
        const quarterMonth = Math.floor(month / 3) * 3
        const firstDay = new Date(year, quarterMonth, 1)
        const lastDay = new Date(year, quarterMonth + 3, 0)

        return {
          from: formatDate(firstDay),
          to: formatDate(lastDay)
        }
      }

      case 'year': {
        const firstDay = new Date(year, 0, 1)
        const lastDay = new Date(year, 11, 31)

        return {
          from: formatDate(firstDay),
          to: formatDate(lastDay)
        }
      }

      case 'allTime': {
        // The routes start "all time" at the first record of the clinic
        return {
          from: ALL_TIME_START,
          to: today
        }
      }

      default:
        return { from: '', to: '' }
    }
  }, [period, customRange, today])

  // Calculate previous range for comparison
  const previousRange = useMemo((): DateRange | undefined => {
    // Nothing came before "all time", and it can only grow against itself a year ago
    if (comparison === 'none' || period === 'allTime' || !currentRange.from || !currentRange.to) {
      return undefined
    }

    if (comparison === 'previous') {
      // Previous period of same length
      return getPreviousPeriodRange(currentRange.from, currentRange.to)
    }

    if (comparison === 'last-year') {
      return getSamePeriodLastYear(currentRange.from, currentRange.to)
    }

    return undefined
  }, [comparison, currentRange, period])

  return {
    period,
    granularity,
    comparison,
    customRange,
    currentRange,
    previousRange,
    setPeriod,
    setGranularity,
    setComparison,
    setCustomRange
  }
}

function formatDate(date: Date): string {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}
