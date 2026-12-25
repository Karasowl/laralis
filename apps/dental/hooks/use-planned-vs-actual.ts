'use client'

import type { MonthsCoverage } from '@/lib/calc/period'
import { useAnalyticsQuery } from './use-analytics-query'

export interface CategoryVariance {
  category: string
  planned_cents: number
  actual_cents: number
  variance_cents: number
  variance_pct: number | null
}

export interface PlannedVsActualData {
  total_planned_cents: number
  total_actual_cents: number
  total_variance_cents: number
  total_variance_pct: number | null
  category_breakdown: CategoryVariance[]
  /** Months that the plan adds up, each one whole. */
  planned_months: number
  /** Only when the dates take all their months, spending less than planned is a saving. */
  coverage: MonthsCoverage
  period: {
    start: string | null
    end: string | null
  }
  planned_count: number
  actual_count: number
}

interface UsePlannedVsActualOptions {
  clinicId?: string
  startDate?: string  // YYYY-MM-DD
  endDate?: string    // YYYY-MM-DD
  autoFetch?: boolean
}

export function usePlannedVsActual(options: UsePlannedVsActualOptions = {}) {
  const { clinicId, startDate, endDate, autoFetch = true } = options

  const params = new URLSearchParams()
  if (clinicId) params.set('clinic_id', clinicId)
  if (startDate) params.set('start_date', startDate)
  if (endDate) params.set('end_date', endDate)

  const endpoint = clinicId
    ? `/api/analytics/planned-vs-actual?${params.toString()}`
    : null

  const { data, loading, error, refetch } = useAnalyticsQuery<PlannedVsActualData>(endpoint, autoFetch)

  return {
    data,
    loading,
    error,
    refetch
  }
}
