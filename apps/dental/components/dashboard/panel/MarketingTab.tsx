'use client'

import { useMemo } from 'react'
import { useLocale } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'
import { detectPreset } from '@/components/ui/smart-filters'
import type { CACTrendData } from '@/hooks/use-cac-trend'
import type { CampaignROIResponse } from '@/hooks/use-campaign-roi'
import type { MarketingMetrics as MarketingMetricsData } from '@/hooks/use-marketing-metrics'
import { calculateTargetCAC } from '@/lib/calc/marketing'
import { AcquisitionTrendsChart } from '../marketing/AcquisitionTrendsChart'
import { CACTrendChart } from '../marketing/CACTrendChart'
import { ChannelROIChart } from '../marketing/ChannelROIChart'
import { MARKETING_GRID, MarketingMetrics } from '../marketing/MarketingMetrics'
import {
  buildAcquisitionView,
  buildCacView,
  totalCampaigns,
  type AcquisitionPoint,
} from '../marketing/marketing-view'
import { MarketingROITable } from '../MarketingROITable'
import { PanelBlock } from './PanelBlock'
import { PanelError } from './PanelNotices'
import { TWO_COLUMNS } from './PanelSkeletons'
import type { PeriodTabProps } from './ProfitabilityTab'
import { usePanelQuery } from './use-panel-query'

export function MarketingTab({ clinicId, range }: PeriodTabProps) {
  const locale = useLocale()
  const query = `clinicId=${clinicId}&startDate=${range.from}&endDate=${range.to}`
  const metrics = usePanelQuery<MarketingMetricsData>(`/api/analytics/marketing-metrics?${query}`)
  // One answer for the table, the chart and the return of the cards, so they cannot disagree
  const campaigns = usePanelQuery<CampaignROIResponse>(`/api/marketing/campaigns/roi?${query}`)
  const cac = usePanelQuery<CACTrendData>(`/api/analytics/cac-trend?${query}`)
  const acquisition = usePanelQuery<{ data: AcquisitionPoint[] }>(
    `/api/analytics/acquisition-trends?${query}&projectionMonths=3`
  )

  const view = useMemo(() => {
    const options = { locale, allTime: detectPreset(range) === 'allTime' }
    return {
      acquisition: acquisition.data && buildAcquisitionView(acquisition.data.data, range, options),
      cac: cac.data && buildCacView(cac.data.trend, range, options),
    }
  }, [acquisition.data, cac.data, range, locale])

  const all = [metrics, campaigns, cac, acquisition]
  if (all.every((item) => item.failed)) {
    return <PanelError onRetry={() => all.forEach((item) => item.retry())} />
  }

  const roas = campaigns.data ? totalCampaigns(campaigns.data.data).roas : undefined

  return (
    <>
      {metrics.loading || campaigns.loading ? (
        <div className={MARKETING_GRID}>
          {[1, 2, 3, 4, 5].map((item) => <Skeleton key={item} className="h-40 sm:h-44" />)}
        </div>
      ) : (
        <PanelBlock query={metrics} skeleton={null}>
          {(data) => <MarketingMetrics data={data} roas={roas} />}
        </PanelBlock>
      )}

      <PanelBlock query={campaigns} skeleton={<Skeleton className="h-96" />}>
        {({ data }) => <MarketingROITable campaigns={data} />}
      </PanelBlock>

      <PanelBlock query={acquisition} skeleton={<Skeleton className="h-96" />}>
        {() => view.acquisition && <AcquisitionTrendsChart view={view.acquisition} />}
      </PanelBlock>

      <div className={TWO_COLUMNS}>
        {campaigns.loading && <Skeleton className="h-[480px]" />}
        {campaigns.data && <ChannelROIChart campaigns={campaigns.data.data} />}
        {cac.data && metrics.loading ? <Skeleton className="h-[480px]" /> : (
          <PanelBlock query={cac} skeleton={<Skeleton className="h-[480px]" />}>
            {() => view.cac && (
              <CACTrendChart
                view={view.cac}
                targetCents={metrics.data ? calculateTargetCAC(metrics.data.metrics.ltv.cents) : 0}
              />
            )}
          </PanelBlock>
        )}
      </div>
    </>
  )
}
