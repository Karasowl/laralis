'use client'

import type { ROIAnalysis } from '@/app/api/analytics/service-roi/route'
import { ServiceROIAnalysis } from '../ServiceROIAnalysis'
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

  return (
    <PanelBlock query={analysis} skeleton={<TabSkeleton />}>
      {(data) => <ServiceROIAnalysis data={data} />}
    </PanelBlock>
  )
}
