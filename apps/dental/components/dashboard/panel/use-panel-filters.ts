import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { detectPreset, type FilterConfig, type FilterValues } from '@/components/ui/smart-filters'
import { useDateFilter } from '@/hooks/use-date-filter'
import { chooseGranularity, type Granularity } from '@/lib/calc/buckets'
import { clinicToday, parseLocalDate } from '@/lib/date-utils'
import type { ChartGranularity } from '../RevenueChart'
import { allTimeInPicker, resolvePeriodSelection, type PeriodRange } from './panel-period'

export interface PanelComparison {
  type: 'previous' | 'last-year'
  range: PeriodRange
}

const CHECK_DAY_EVERY_MS = 60_000

/** Runs when midnight goes by, or when the tab is opened again on another day. */
function useNewDay(onNewDay: () => void) {
  const latest = useRef(onNewDay)
  latest.current = onNewDay

  useEffect(() => {
    let day = clinicToday().toDateString()
    const check = () => {
      const today = clinicToday().toDateString()
      if (today === day) return
      day = today
      latest.current()
    }
    const timer = setInterval(check, CHECK_DAY_EVERY_MS)
    document.addEventListener('visibilitychange', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
    }
  }, [])
}

/**
 * Period, grouping and comparison of the panel, in the shape the filter bar uses.
 * Only the summary groups and compares, so the other tabs just ask for the period.
 */
export function usePanelFilters({ periodOnly }: { periodOnly: boolean }) {
  const t = useTranslations('dashboardComponents.dateFilter')
  const {
    period,
    customRange,
    currentRange,
    previousRange,
    comparison,
    setPeriod,
    setCustomRange,
    setComparison,
  } = useDateFilter()

  // The panel stays open at the front desk, and "this month" has to move on with the calendar
  useNewDay(() => setCustomRange({ ...customRange }))

  const [range, shownRange] = useMemo<[PeriodRange, PeriodRange]>(() => (period === 'allTime'
    ? [{ ...currentRange, allTime: true }, allTimeInPicker()]
    : [currentRange, currentRange]
  ), [period, currentRange])

  // A choice lasts while the period has a similar length: days suit a month, not six years
  const automatic = chooseGranularity(parseLocalDate(currentRange.from), parseLocalDate(currentRange.to))
  const [chosen, setChosen] = useState<{ value: ChartGranularity; instead: Granularity } | null>(null)
  const granularity = chosen?.instead === automatic ? chosen.value : automatic
  const setGranularity = useCallback(
    (value: ChartGranularity) => setChosen({ value, instead: automatic }),
    [automatic]
  )

  const filters = useMemo<FilterConfig[]>(() => {
    const period: FilterConfig = { key: 'dateRange', label: t('selectPeriod'), type: 'date-range' }
    if (periodOnly) return [period]
    return [
      period,
      { key: 'granularity', label: t('breakdown'), type: 'granularity' },
      { key: 'comparison', label: t('compareWith'), type: 'comparison' },
    ]
  }, [periodOnly, t])

  const values = useMemo<FilterValues>(() => (periodOnly
    ? { dateRange: shownRange }
    : { dateRange: shownRange, granularity, comparison: comparison === 'last-year' ? 'lastYear' : comparison }
  ), [periodOnly, shownRange, granularity, comparison])

  const onChange = useCallback((next: FilterValues) => {
    // "Clear all" is only offered when another filter has something to clear
    const isReset = next.granularity !== values.granularity || next.comparison !== values.comparison
    const selection = resolvePeriodSelection(next.dateRange, shownRange, detectPreset, isReset)
    if (selection.action === 'period') {
      setCustomRange({ from: '', to: '' })
      setPeriod(selection.period)
    } else if (selection.action === 'custom') {
      setCustomRange(selection.range)
      setPeriod('custom')
    }

    // The bar sends all its values, only a different one is a choice of the person
    if (next.granularity && next.granularity !== granularity) setGranularity(next.granularity)
    if (next.comparison) setComparison(next.comparison === 'lastYear' ? 'last-year' : next.comparison)
  }, [shownRange, values, granularity, setComparison, setCustomRange, setGranularity, setPeriod])

  const compareWith = useMemo<PanelComparison | null>(
    () => (previousRange && comparison !== 'none' ? { type: comparison, range: previousRange } : null),
    [comparison, previousRange]
  )

  return { range, comparison: compareWith, granularity, setGranularity, filters, values, onChange }
}
