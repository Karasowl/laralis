'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { useBackgroundRefresh } from '@/hooks/use-analytics-query'
import { useParallelApi } from '@/hooks/use-api'
import { ActivityItem } from '@/components/dashboard/RecentActivity'
import { parseISO } from 'date-fns'
import { compareValues } from '@/lib/calc/metrics'

export interface DashboardMetrics {
  revenue: {
    current: number
    previous: number
    change: number | null
  }
  expenses: {
    current: number
    previous: number
    change: number | null
  }
  patients: {
    total: number
    new: number
    attended: number
    active: number
    change: number | null
  }
  treatments: {
    total: number
    completed: number
    pending: number
  }
  supplies: {
    lowStock: number
    totalValue: number
  }
  appointments: {
    today: number
    week: number
  }
}

export interface ChartData {
  revenue: Array<{ month: string; revenue: number; expenses: number }>
  categories: Array<{ name: string; value: number }>
  services: Array<{ name: string; count: number; revenue: number }>
}

interface UseDashboardOptions {
  clinicId?: string
  period?: 'day' | 'week' | 'month' | 'year' | 'custom'
  from?: string
  to?: string
  chartGranularity?: 'day' | 'week' | 'biweek' | 'month'
  // Comparison period support
  previousFrom?: string
  previousTo?: string
  comparisonEnabled?: boolean
}

interface ComparedValue {
  current: number
  previous: number
  change: number | null
  trend: 'up' | 'down' | 'flat' | null
}

export type ComparisonData = Record<'revenue' | 'expenses' | 'treatments' | 'patients', ComparedValue>

interface DashboardState {
  metrics: DashboardMetrics
  charts: ChartData
  activities: ActivityItem[]
  comparison: ComparisonData | null
  loading: boolean
  error: string | null
}

// Single Responsibility: Dashboard data aggregation
export class DashboardAggregator {
  static aggregateMetrics(data: any[]): DashboardMetrics {
    // This would process raw API data into metrics
    // Simplified for example
    return {
      revenue: {
        // Accept multiple shapes: {revenue:{current}}, {total}, {total_cents}
        current: (data[0]?.revenue?.current ?? data[0]?.total ?? data[0]?.total_cents ?? 0),
        previous: (data[0]?.revenue?.previous ?? data[0]?.previous ?? 0),
        change: null
      },
      expenses: {
        current: (data[1]?.expenses?.current ?? data[1]?.total ?? 0),
        previous: (data[1]?.expenses?.previous ?? data[1]?.previous ?? 0),
        change: null
      },
      patients: {
        total: (data[2]?.patients?.total ?? data[2]?.total ?? 0),
        new: (data[2]?.patients?.new ?? data[2]?.new ?? 0),
        attended: (data[2]?.patients?.attended ?? data[2]?.attended ?? 0),
        active: (data[2]?.patients?.active ?? data[2]?.active ?? 0),
        change: null
      },
      treatments: {
        total: (data[3]?.treatments?.total ?? data[3]?.total ?? 0),
        completed: (data[3]?.treatments?.completed ?? data[3]?.completed ?? 0),
        pending: (data[3]?.treatments?.pending ?? data[3]?.pending ?? 0)
      },
      supplies: {
        lowStock: data[4]?.supplies?.lowStock || 0,
        totalValue: data[4]?.supplies?.totalValue || 0
      },
      appointments: {
        today: data[5]?.appointments?.today || 0,
        week: data[5]?.appointments?.week || 0
      }
    }
  }

  static processChartData(data: any[]): ChartData {
    return {
      revenue: data[0]?.revenue || [],
      categories: data[1]?.categories || [],
      services: data[2]?.services || []
    }
  }

  static processActivities(data: any): ActivityItem[] {
    const pickArray = (input: any): any[] => {
      if (Array.isArray(input)) return input
      if (input && Array.isArray(input.data)) return input.data
      if (input && input.data && Array.isArray(input.data.data)) return input.data.data
      if (input && Array.isArray(input.items)) return input.items
      if (input && Array.isArray(input.activities)) return input.activities
      return []
    }

    const activities = pickArray(data)

    const toValidDate = (input: any): Date | null => {
      if (!input && input !== 0) return null
      try {
        if (input instanceof Date) {
          return isNaN(input.getTime()) ? null : input
        }
        if (typeof input === 'number') {
          const d = new Date(input)
          return isNaN(d.getTime()) ? null : d
        }
        if (typeof input === 'string') {
          const s = input.trim()
          // Try numeric timestamp in string
          const maybeNum = Number(s)
          if (!Number.isNaN(maybeNum)) {
            const dNum = new Date(maybeNum)
            if (!isNaN(dNum.getTime())) return dNum
          }
          // Try ISO parse first
          const dIso = parseISO(s)
          if (!isNaN(dIso.getTime())) return dIso
          // Fallback to native Date parser
          const d = new Date(s)
          return isNaN(d.getTime()) ? null : d
        }
      } catch {}
      return null
    }

    return activities
      .map((item: any) => {
        const rawTs = item.created_at ?? item.timestamp ?? item.date ?? item.createdAt
        const ts = toValidDate(rawTs)
        if (!ts) return null
        const ai: ActivityItem = {
          id: String(item.id ?? `${item.type ?? 'activity'}-${Math.random().toString(36).slice(2)}`),
          type: (item.type ?? 'treatment') as ActivityItem['type'],
          title: item.title ?? item.name ?? 'Activity',
          description: item.description ?? undefined,
          amount: item.amount_cents ?? item.amount ?? undefined,
          timestamp: ts,
          user: item.user_name ?? item.user ?? undefined
        }
        return ai
      })
      .filter(Boolean) as ActivityItem[]
  }
}

/**
 * What each request of the dashboard must bring, in the order they are asked. The last
 * four are the ones of the previous period and are only there when it is compared.
 */
const EXPECTED_ANSWERS = [
  'revenue', 'expenses', 'patients', 'treatments', null, 'revenue', 'categories', null,
  'revenue', 'expenses', 'patients', 'treatments',
]

/**
 * A request that failed comes back as {}. Taken as a zero, the month would show no
 * income or no expenses.
 */
function findMissingAnswers(results: any[]): number[] {
  return results.flatMap((result, index) => EXPECTED_ANSWERS[index] && !result?.[EXPECTED_ANSWERS[index]!] ? [index] : [])
}

const compare = (current: number, previous: number) => ({
  current,
  previous,
  ...compareValues(current, previous),
})

// Main hook following Dependency Inversion
export function useDashboard(
  options: UseDashboardOptions = {}
): DashboardState & { refetch: () => Promise<void> } {
  const {
    clinicId,
    period = 'month',
    from,
    to,
    chartGranularity = 'month',
    previousFrom,
    previousTo,
    comparisonEnabled = false
  } = options

  const [state, setState] = useState<DashboardState>({
    metrics: {
      revenue: { current: 0, previous: 0, change: null },
      expenses: { current: 0, previous: 0, change: null },
      patients: { total: 0, new: 0, attended: 0, active: 0, change: null },
      treatments: { total: 0, completed: 0, pending: 0 },
      supplies: { lowStock: 0, totalValue: 0 },
      appointments: { today: 0, week: 0 }
    },
    charts: {
      revenue: [],
      categories: [],
      services: []
    },
    activities: [],
    comparison: null,
    loading: true,
    error: null
  })

  const { fetchAll } = useParallelApi()
  const t = useTranslations('dashboard')
  const translate = useRef(t)
  translate.current = t
  // Only the last request may write: a slow answer of the previous period must not
  // replace the numbers of the one that is selected now.
  const lastRequest = useRef(0)
  // A refresh must not replace the answer that the person is waiting for
  const waiting = useRef(false)
  const lastChartRequest = useRef(0)
  const granularity = useRef(chartGranularity)
  granularity.current = chartGranularity
  const loadedGranularity = useRef(chartGranularity)

  const range = from && to ? `&date_from=${from}&date_to=${to}` : ''
  const chartEndpoint = useCallback(
    (detail: string) =>
      `/api/dashboard/charts/revenue?clinicId=${clinicId}&period=${period}&granularity=${detail}${range}`,
    [clinicId, period, range]
  )

  const loadDashboardData = useCallback(async ({ background = false } = {}) => {
    if (background && waiting.current) return
    const request = ++lastRequest.current
    waiting.current = !background && Boolean(clinicId)
    if (!clinicId) {
      // If there is no clinic selected, don't keep the UI in skeleton state.
      // Render with empty metrics and wait until a clinic is chosen to fetch.
      setState(prev => ({ ...prev, loading: false, error: null }))
      return
    }

    try {
      if (!background) setState(prev => ({ ...prev, loading: true, error: null }))

      // Fetch all dashboard data in parallel
      // ALWAYS pass date range when available to ensure consistent filtering across all metrics
      const detail = granularity.current
      const chartRequest = ++lastChartRequest.current
      const previousRange = previousFrom && previousTo ? `&date_from=${previousFrom}&date_to=${previousTo}` : ''

      const baseEndpoints = [
        { endpoint: `/api/dashboard/revenue?clinicId=${clinicId}&period=${period}${range}` },
        { endpoint: `/api/dashboard/expenses?clinicId=${clinicId}&period=${period}${range}` },
        { endpoint: `/api/dashboard/patients?clinicId=${clinicId}&period=${period}${range}` },
        { endpoint: `/api/dashboard/treatments?clinicId=${clinicId}&period=${period}${range}` },
        { endpoint: `/api/dashboard/supplies?clinicId=${clinicId}` },
        { endpoint: chartEndpoint(detail) },
        { endpoint: `/api/dashboard/charts/categories?clinicId=${clinicId}&period=${period}${range}` },
        { endpoint: `/api/dashboard/activities?clinicId=${clinicId}&limit=10` }
      ]

      // Add comparison endpoints if enabled
      const comparisonEndpoints = comparisonEnabled && previousFrom && previousTo ? [
        { endpoint: `/api/dashboard/revenue?clinicId=${clinicId}&period=${period}${previousRange}` },
        { endpoint: `/api/dashboard/expenses?clinicId=${clinicId}&period=${period}${previousRange}` },
        { endpoint: `/api/dashboard/patients?clinicId=${clinicId}&period=${period}${previousRange}` },
        { endpoint: `/api/dashboard/treatments?clinicId=${clinicId}&period=${period}${previousRange}` }
      ] : []

      const endpoints = [...baseEndpoints, ...comparisonEndpoints]
      const results = await fetchAll<any[]>(endpoints)
      if (request !== lastRequest.current) return
      const missing = findMissingAnswers(results)
      if (missing.length > 0) {
        const retried = await fetchAll<any[]>(missing.map(index => endpoints[index]))
        if (request !== lastRequest.current) return
        missing.forEach((index, position) => { results[index] = retried[position] })
      }
      const isComplete = findMissingAnswers(results).length === 0
      // When the refresh of every five minutes fails, what is on screen is still true
      if (background && !isComplete) return

      // Process metrics
      const metricsData = results.slice(0, 5)
      const metrics = DashboardAggregator.aggregateMetrics(metricsData)

      // Process chart data
      const chartData = results.slice(5, 7)
      const charts = DashboardAggregator.processChartData(chartData)

      // Process activities
      const activities = DashboardAggregator.processActivities(results[7]?.data || results[7])

      // Process comparison data if enabled
      let comparison: ComparisonData | null = null
      if (comparisonEndpoints.length > 0 && isComplete) {
        const previous = DashboardAggregator.aggregateMetrics(results.slice(baseEndpoints.length))
        comparison = {
          revenue: compare(metrics.revenue.current, previous.revenue.current),
          expenses: compare(metrics.expenses.current, previous.expenses.current),
          treatments: compare(metrics.treatments.total, previous.treatments.total),
          patients: compare(metrics.patients.attended, previous.patients.attended)
        }
      }

      waiting.current = false
      if (chartRequest === lastChartRequest.current) loadedGranularity.current = detail
      setState(prev => ({
        metrics,
        // The person may have changed the detail of the chart while this was loading
        charts: chartRequest === lastChartRequest.current
          ? charts
          : { ...charts, revenue: prev.charts.revenue },
        activities,
        comparison,
        loading: false,
        error: isComplete ? null : translate.current('error_generic')
      }))

    } catch (err) {
      if (request !== lastRequest.current) return
      waiting.current = false
      console.error('Dashboard error:', err)
      if (!background) setState(prev => ({ ...prev, error: translate.current('error_generic'), loading: false }))
    }
  }, [clinicId, period, range, chartEndpoint, previousFrom, previousTo, comparisonEnabled, fetchAll])

  // Always attempt a load, to clear the skeleton when the clinic is missing
  useEffect(() => {
    loadDashboardData()
  }, [loadDashboardData])

  useBackgroundRefresh(() => loadDashboardData({ background: true }), Boolean(clinicId))

  // Changing day, week or month only reloads the chart. The rest of the page stays.
  useEffect(() => {
    if (!clinicId || loadedGranularity.current === chartGranularity) return
    loadedGranularity.current = chartGranularity
    const request = ++lastChartRequest.current
    const loadChart = async (canRetry: boolean) => {
      const [data] = await fetchAll<any[]>([{ endpoint: chartEndpoint(chartGranularity) }])
      if (request !== lastChartRequest.current) return
      if (data?.revenue) setState(prev => ({ ...prev, charts: { ...prev.charts, revenue: data.revenue } }))
      else if (canRetry) await loadChart(false)
    }
    void loadChart(true)
  }, [clinicId, chartGranularity, chartEndpoint, fetchAll])

  return { ...state, refetch: () => loadDashboardData() }
}
