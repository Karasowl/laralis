'use client'

import { ReportsAdvanced } from '@/app/reports/ReportsAdvanced'
import type { ReportsKpis } from '@/hooks/use-reports'
import type { BusinessInsights } from '@/lib/analytics'
import { PanelBlock } from './PanelBlock'
import { TabSkeleton } from './PanelSkeletons'
import { untilToday } from './panel-period'
import type { PeriodTabProps } from './ProfitabilityTab'
import { usePanelQuery } from './use-panel-query'

interface PatientsCapacityTabProps extends PeriodTabProps {
  canSeeServices: boolean
}

export function PatientsCapacityTab({ clinicId, range, canSeeServices }: PatientsCapacityTabProps) {
  // The days to come have no patients yet, and they would water down the averages per day
  const { from, to } = untilToday(range)
  const summary = usePanelQuery<{ data: { insights: BusinessInsights; kpis: ReportsKpis } }>(
    `/api/reports/summary?clinicId=${clinicId}&from=${from}&to=${to}`
  )
  const services = usePanelQuery<{ id: string; name: string }[]>(
    canSeeServices ? `/api/services?clinicId=${clinicId}` : null,
    { hasNoCard: true }
  )

  return (
    <PanelBlock query={summary} skeleton={<TabSkeleton />}>
      {({ data: { insights, kpis } }) => (
        // It only gives the names. Without them each service shows its number
        services.loading ? <TabSkeleton /> : (
          <ReportsAdvanced
            insights={insights}
            treatmentCount={kpis.treatmentCount}
            services={services.data ?? []}
          />
        )
      )}
    </PanelBlock>
  )
}
