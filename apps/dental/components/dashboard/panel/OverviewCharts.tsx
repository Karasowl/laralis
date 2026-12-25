'use client'

import { useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'
import { RevenueChart, type ChartGranularity } from '../RevenueChart'
import { labelPoints, skipEmptyStart } from './chart-points'
import { PanelBlock } from './PanelBlock'
import { CHART_HEIGHT, TWO_COLUMNS } from './PanelSkeletons'
import { untilToday, type PeriodRange } from './panel-period'
import { ServiceBreakdownBlock } from './ServiceBreakdownBlock'
import type { ServiceMetric } from './service-slices'
import { usePanelQuery } from './use-panel-query'

interface OverviewChartsProps {
  clinicId: string
  range: PeriodRange
  granularity: ChartGranularity
  onGranularityChange: (granularity: ChartGranularity) => void
  serviceMetric: ServiceMetric
  onServiceMetricChange: (metric: ServiceMetric) => void
}

interface RevenueSeries {
  revenue: Array<{ month: string; revenue: number; expenses: number }>
}

export function OverviewCharts({
  clinicId, range, granularity, onGranularityChange, serviceMetric, onServiceMetricChange,
}: OverviewChartsProps) {
  const locale = useLocale()
  // The days to come have nothing yet, and drawn at zero they look like a business that fell
  const shown = useMemo(() => untilToday(range), [range])
  const query = `clinicId=${clinicId}&period=custom&date_from=${shown.from}&date_to=${shown.to}`
  // Another grouping redraws the same period, so the chart stays until the new points arrive
  const income = usePanelQuery<RevenueSeries>(
    `/api/dashboard/charts/revenue?${query}&granularity=${granularity}`,
    { autoRefresh: true, keepPrevious: true }
  )

  // Until then its points still belong to the previous grouping
  const [drawn, setDrawn] = useState(granularity)
  if (!income.refreshing && drawn !== granularity) setDrawn(granularity)

  const points = useMemo(() => {
    const labelled = labelPoints(income.data?.revenue ?? [], shown, drawn, locale)
    return range.allTime
      ? skipEmptyStart(labelled, (point) => point.revenue !== 0 || point.expenses !== 0)
      : labelled
  }, [income.data, range.allTime, shown, drawn, locale])

  return (
    <div className={TWO_COLUMNS}>
      <PanelBlock query={income} skeleton={<Skeleton className={CHART_HEIGHT} />}>
        {() => (
          <RevenueChart
            data={points}
            granularity={granularity}
            onGranularityChange={onGranularityChange}
            refreshing={income.refreshing}
            untilToday={shown.to !== range.to}
          />
        )}
      </PanelBlock>
      <ServiceBreakdownBlock
        clinicId={clinicId}
        range={range}
        metric={serviceMetric}
        onMetricChange={onServiceMetricChange}
      />
    </div>
  )
}
