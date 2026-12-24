'use client'

import { useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import type { ROIAnalysis } from '@/app/api/analytics/service-roi/route'
import { CategoryBreakdown } from '../CategoryBreakdown'
import { PanelBlock } from './PanelBlock'
import { PanelError } from './PanelNotices'
import { CHART_HEIGHT } from './PanelSkeletons'
import type { PeriodTabProps } from './ProfitabilityTab'
import { amountsOf, type ServiceAmount, type ServiceMetric } from './service-slices'
import { usePanelQuery } from './use-panel-query'

interface ServiceBreakdownBlockProps extends PeriodTabProps {
  metric: ServiceMetric
  onMetricChange: (metric: ServiceMetric) => void
}

/** What each service collected. Its profit and its count are only asked for when somebody wants them. */
export function ServiceBreakdownBlock({ clinicId, range, metric, onMetricChange }: ServiceBreakdownBlockProps) {
  const [startedWith] = useState(metric)
  const [wantsResults, setWantsResults] = useState(metric !== 'collected')
  const collected = usePanelQuery<{ categories: ServiceAmount[] }>(
    `/api/dashboard/charts/categories?clinicId=${clinicId}&period=custom&date_from=${range.from}&date_to=${range.to}`,
    { autoRefresh: true }
  )
  const results = usePanelQuery<ROIAnalysis>(
    wantsResults
      ? `/api/analytics/service-roi?clinicId=${clinicId}&startDate=${range.from}&endDate=${range.to}`
      : null,
    { autoRefresh: true }
  )

  const change = (next: ServiceMetric) => {
    onMetricChange(next)
    if (next !== 'collected') setWantsResults(true)
  }

  return (
    <PanelBlock query={collected} skeleton={<Skeleton className={CHART_HEIGHT} />}>
      {(data) => {
        // The measure comes from another period, there is nothing drawn yet to leave on screen
        if (startedWith !== 'collected' && results.loading) return <Skeleton className={CHART_HEIGHT} />

        const amounts = metric !== 'collected' && results.data ? amountsOf(results.data.services, metric) : null
        return (
          <CategoryBreakdown
            data={amounts ?? data.categories}
            colorsOf={data.categories}
            metric={metric}
            drawn={amounts ? metric : 'collected'}
            onMetricChange={change}
            error={metric !== 'collected' && results.failed ? <PanelError onRetry={results.retry} /> : undefined}
          />
        )
      }}
    </PanelBlock>
  )
}
