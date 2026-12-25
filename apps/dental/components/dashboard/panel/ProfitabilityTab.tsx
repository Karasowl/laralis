'use client'

import { Skeleton } from '@/components/ui/skeleton'
import type { ROIAnalysis } from '@/app/api/analytics/service-roi/route'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { ServiceROIAnalysis } from '../ServiceROIAnalysis'
import { ProfitBridgeCard } from '../profitability/ProfitBridgeCard'
import { PanelBlock } from './PanelBlock'
import { TabSkeleton } from './PanelSkeletons'
import type { PeriodRange } from './panel-period'
import { usePanelQuery } from './use-panel-query'

export interface PeriodTabProps {
  clinicId: string
  range: PeriodRange
}

export function ProfitabilityTab({ clinicId, range }: PeriodTabProps) {
  const analysis = usePanelQuery<ROIAnalysis>(
    `/api/analytics/service-roi?clinicId=${clinicId}&startDate=${range.from}&endDate=${range.to}`
  )
  const profit = usePanelQuery<ProfitAnalysisData>(
    `/api/analytics/profit-analysis?clinic_id=${clinicId}&start_date=${range.from}&end_date=${range.to}`
  )

  return (
    <PanelBlock query={analysis} skeleton={<TabSkeleton />}>
      {(data) => (
        <ServiceROIAnalysis data={data}>
          <PanelBlock query={profit} skeleton={<Skeleton className="h-72" />}>
            {(answer) => <ProfitBridgeCard treatmentsProfitCents={data.totals.total_profit_cents} profit={answer} />}
          </PanelBlock>
        </ServiceROIAnalysis>
      )}
    </PanelBlock>
  )
}
