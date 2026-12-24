'use client'

import { useAnalyticsQuery } from './use-analytics-query'
import { BusinessInsights } from '@/lib/analytics'

interface UseReportsOptions {
  clinicId?: string
  autoLoad?: boolean
  startDate?: string  // YYYY-MM-DD format
  endDate?: string    // YYYY-MM-DD format
}

interface DashboardData {
  patientsMonth: number
  treatmentsMonth: number
  revenueMonth: number
  averageMargin: number
}

interface ReportsSummaryResponse {
  data: {
    dashboard: DashboardData
    insights: BusinessInsights
    kpis: {
      avgTreatmentValue: number
      avgMargin: number
      avgPatientsPerDay: number
      avgNewPatientsPerDay: number
      treatmentCount: number
    }
  }
}

export type ReportsKpis = ReportsSummaryResponse['data']['kpis']

const EMPTY_DASHBOARD: DashboardData = {
  patientsMonth: 0,
  treatmentsMonth: 0,
  revenueMonth: 0,
  averageMargin: 0,
}

export function useReports(options: UseReportsOptions = {}) {
  const { clinicId, autoLoad = true, startDate, endDate } = options

  const params = new URLSearchParams()
  if (clinicId) params.set('clinicId', clinicId)
  if (startDate) params.set('from', startDate)
  if (endDate) params.set('to', endDate)

  const { data, loading, error, refetch } = useAnalyticsQuery<ReportsSummaryResponse>(
    clinicId ? `/api/reports/summary?${params.toString()}` : null,
    autoLoad
  )

  return {
    dashboardData: data?.data.dashboard ?? EMPTY_DASHBOARD,
    insights: data?.data.insights ?? null,
    kpis: data?.data.kpis ?? null,
    loading,
    error,
    fetchReportsData: refetch,
  }
}
