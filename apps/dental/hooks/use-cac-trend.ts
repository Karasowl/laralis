'use client'

import { useAnalyticsQuery } from './use-analytics-query'

export interface CACTrendMonth {
  month: string
  period: string
  cacCents: number
  expensesCents: number
  newPatients: number
}

export interface CACTrendData {
  months: number
  trend: CACTrendMonth[]
  summary: {
    currentCACCents: number
    /** What a new patient has cost since the clinic began, until the end of the period. */
    averageCACCents: number
    /** There was enough before the period to compare it with that average. */
    hasHistory: boolean
    lowestCACCents: number
    highestCACCents: number
  }
}

interface UseCACTrendOptions {
  clinicId?: string
  months?: number        // mantener para backwards compatibility
  startDate?: string     // formato YYYY-MM-DD
  endDate?: string       // formato YYYY-MM-DD
}

export function useCACTrend(options: UseCACTrendOptions = {}) {
  const { clinicId, months = 12, startDate, endDate } = options

  const params = new URLSearchParams()
  if (clinicId) params.set('clinicId', clinicId)

  // Preferir fechas específicas sobre months
  if (startDate && endDate) {
    params.set('startDate', startDate)
    params.set('endDate', endDate)
  } else {
    params.set('months', months.toString())
  }

  const endpoint = clinicId
    ? `/api/analytics/cac-trend?${params.toString()}`
    : null

  const { data, loading, error, refetch } = useAnalyticsQuery<CACTrendData>(endpoint)

  return {
    data,
    loading,
    error,
    refetch
  }
}
