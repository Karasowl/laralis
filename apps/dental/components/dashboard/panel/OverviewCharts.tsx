'use client'

import { useMemo, useState } from 'react'
import { useLocale } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'
import { detectPreset } from '@/components/ui/smart-filters'
import { CategoryBreakdown } from '../CategoryBreakdown'
import { RevenueChart, type ChartGranularity } from '../RevenueChart'
import { labelPoints, skipEmptyStart } from './chart-points'
import { PanelBlock } from './PanelBlock'
import { CHART_HEIGHT, TWO_COLUMNS } from './PanelSkeletons'
import type { PeriodRange } from './panel-period'
import type { ServiceAmount } from './service-slices'
import { usePanelQuery } from './use-panel-query'

interface OverviewChartsProps {
  clinicId: string
  range: PeriodRange
  granularity: ChartGranularity
  onGranularityChange: (granularity: ChartGranularity) => void
}

interface RevenueSeries {
  revenue: Array<{ month: string; revenue: number; expenses: number }>
}

export function OverviewCharts({ clinicId, range, granularity, onGranularityChange }: OverviewChartsProps) {
  const locale = useLocale()
  const query = `clinicId=${clinicId}&period=custom&date_from=${range.from}&date_to=${range.to}`
  // Another grouping redraws the same period, so the chart stays until the new points arrive
  const income = usePanelQuery<RevenueSeries>(
    `/api/dashboard/charts/revenue?${query}&granularity=${granularity}`,
    { autoRefresh: true, keepPrevious: true }
  )
  const services = usePanelQuery<{ categories: ServiceAmount[] }>(
    `/api/dashboard/charts/categories?${query}`,
    { autoRefresh: true }
  )

  // Until then its points still belong to the previous grouping
  const [drawn, setDrawn] = useState(granularity)
  if (!income.refreshing && drawn !== granularity) setDrawn(granularity)

  const points = useMemo(() => {
    const labelled = labelPoints(income.data?.revenue ?? [], range, drawn, locale)
    return detectPreset(range) === 'allTime'
      ? skipEmptyStart(labelled, (point) => point.revenue !== 0 || point.expenses !== 0)
      : labelled
  }, [income.data, range, drawn, locale])

  return (
    <div className={TWO_COLUMNS}>
      <PanelBlock query={income} skeleton={<Skeleton className={CHART_HEIGHT} />}>
        {() => (
          <RevenueChart
            data={points}
            granularity={granularity}
            onGranularityChange={onGranularityChange}
            refreshing={income.refreshing}
          />
        )}
      </PanelBlock>
      <PanelBlock query={services} skeleton={<Skeleton className={CHART_HEIGHT} />}>
        {(data) => <CategoryBreakdown data={data.categories} />}
      </PanelBlock>
    </div>
  )
}
