'use client'

import { useMemo, useState } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { DashboardAggregator } from '@/hooks/use-dashboard'
import type { ComparedPeriods } from '@/lib/calc/comparison'
import { RecentActivity } from '../RecentActivity'
import type { ChartGranularity } from '../RevenueChart'
import { PanelBlock } from './PanelBlock'
import { LowStockNotice, type LowSupply } from './PanelNotices'
import type { PeriodRange } from './panel-period'
import { PeriodOverview } from './PeriodOverview'
import type { ServiceMetric } from './service-slices'
import { useBreakEven } from './use-break-even'
import type { PanelAccess } from './use-panel-access'
import { usePanelQuery } from './use-panel-query'

interface OverviewTabProps {
  clinicId: string
  range: PeriodRange
  comparison: ComparedPeriods | null
  granularity: ChartGranularity
  onGranularityChange: (granularity: ChartGranularity) => void
  access: PanelAccess
}

interface SuppliesAnswer {
  total: number
  lowStock: number
  onlyLow: LowSupply | null
  inventoryValue: number
}

export function OverviewTab({ clinicId, range, access, ...overview }: OverviewTabProps) {
  const supplies = usePanelQuery<SuppliesAnswer>(
    access.supplies ? `/api/dashboard/supplies?clinicId=${clinicId}` : null,
    { autoRefresh: true }
  )
  const activity = usePanelQuery<unknown[]>(
    `/api/dashboard/activities?clinicId=${clinicId}&limit=10`,
    { autoRefresh: true }
  )
  // Kept here so another period does not go back to the first measure
  const [serviceMetric, setServiceMetric] = useState<ServiceMetric>('collected')
  const activities = useMemo(() => DashboardAggregator.processActivities(activity.data), [activity.data])
  // Only one of its requests depends on the period, so it stays above the part that starts again
  const breakEven = useBreakEven(access.breakEven ? clinicId : null, range)

  // Every supply at zero means that the clinic does not count its stock, not that it ran out of everything
  const { total = 0, lowStock = 0, inventoryValue = 0 } = supplies.data ?? {}
  const showsLowStock = lowStock > 0 && (lowStock < total || inventoryValue > 0)

  return (
    <>
      {showsLowStock && <LowStockNotice count={lowStock} only={supplies.data?.onlyLow} />}
      {/* A new period starts from skeletons, so no number stays under dates that are not its own */}
      <PeriodOverview
        key={`${range.from}|${range.to}`}
        clinicId={clinicId}
        range={range}
        access={access}
        breakEven={breakEven}
        above={supplies}
        serviceMetric={serviceMetric}
        onServiceMetricChange={setServiceMetric}
        {...overview}
      />
      <PanelBlock query={activity} skeleton={<Skeleton className="h-[92px]" />}>
        {() => <RecentActivity activities={activities} />}
      </PanelBlock>
    </>
  )
}
