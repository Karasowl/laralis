'use client'

import { useMemo } from 'react'
import { useLocale } from 'next-intl'
import { Skeleton } from '@/components/ui/skeleton'
import type { CACTrendData } from '@/hooks/use-cac-trend'
import type { CampaignROIResponse } from '@/hooks/use-campaign-roi'
import type { MarketingMetrics as MarketingMetricsData } from '@/hooks/use-marketing-metrics'
import type { NewPatientGrowth } from '@/lib/calc/acquisition-trend'
import type { Granularity } from '@/lib/calc/buckets'
import { totalCampaigns } from '@/lib/calc/channel-roi'
import { calculateTargetCAC } from '@/lib/calc/marketing'
import { AcquisitionTrendsChart } from '../marketing/AcquisitionTrendsChart'
import { CACTrendChart } from '../marketing/CACTrendChart'
import { ChannelROIChart } from '../marketing/ChannelROIChart'
import { MARKETING_GRID, MarketingMetrics } from '../marketing/MarketingMetrics'
import {
  buildAcquisitionView,
  buildCacView,
  campaignsOfPeriod,
  type AcquisitionPoint,
} from '../marketing/marketing-view'
import { MarketingROITable } from '../MarketingROITable'
import { PanelBlock } from './PanelBlock'
import { PanelError } from './PanelNotices'
import { TWO_COLUMNS } from './PanelSkeletons'
import { untilToday } from './panel-period'
import type { PeriodTabProps } from './ProfitabilityTab'
import { usePanelQuery } from './use-panel-query'

export function MarketingTab({ clinicId, range }: PeriodTabProps) {
  const locale = useLocale()
  const { from, to } = untilToday(range)
  const { allTime } = range
  const query = `clinicId=${clinicId}&startDate=${from}&endDate=${to}`
  const metrics = usePanelQuery<MarketingMetricsData>(`/api/analytics/marketing-metrics?${query}`)
  // One answer for the table, the chart and the return of the cards, so they cannot disagree
  const campaigns = usePanelQuery<CampaignROIResponse>(`/api/marketing/campaigns/roi?${query}&includeArchived=true`)
  const cac = usePanelQuery<CACTrendData & { granularity?: Granularity }>(`/api/analytics/cac-trend?${query}`)
  // It stops at today by itself, and needs the whole period to find the one before
  const acquisition = usePanelQuery<{
    data: AcquisitionPoint[]
    granularity?: Granularity
    growth: NewPatientGrowth | null
  }>(`/api/analytics/acquisition-trends?clinicId=${clinicId}&startDate=${from}&endDate=${range.to}&projectionMonths=3`)

  const spentCents = metrics.data?.rawData.marketingExpensesCents
  const view = useMemo(() => {
    const options = { locale, allTime }
    return {
      acquisition: acquisition.data && buildAcquisitionView(
        acquisition.data.data,
        { from, to },
        { ...options, unit: acquisition.data.granularity }
      ),
      cac: cac.data && buildCacView(
        cac.data.trend,
        { from, to },
        { ...options, unit: cac.data.granularity, spentCents }
      ),
    }
  }, [acquisition.data, cac.data, from, to, locale, allTime, spentCents])

  const all = [metrics, campaigns, cac, acquisition]
  if (all.every((item) => item.failed)) {
    return <PanelError onRetry={() => all.forEach((item) => item.retry())} />
  }

  const shown = campaignsOfPeriod(campaigns.data?.data ?? [])
  const isNew = campaigns.data?.data.length === 0
  const roas = campaigns.data ? totalCampaigns(shown).roas : undefined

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
        {({ summary }) => (
          <MarketingROITable campaigns={shown} withoutCampaignCents={summary.withoutCampaignCents} isNew={isNew} />
        )}
      </PanelBlock>

      <PanelBlock query={acquisition} skeleton={<Skeleton className="h-96" />}>
        {({ growth }) => view.acquisition && (
          <AcquisitionTrendsChart view={view.acquisition} growth={growth} isOpen={to !== range.to} />
        )}
      </PanelBlock>

      <div className={TWO_COLUMNS}>
        {campaigns.loading && <Skeleton className="h-[480px]" />}
        {campaigns.data && <ChannelROIChart campaigns={shown} isNew={isNew} />}
        {cac.data && metrics.loading ? <Skeleton className="h-[480px]" /> : (
          <PanelBlock query={cac} skeleton={<Skeleton className="h-[480px]" />}>
            {() => view.cac && (
              <CACTrendChart
                view={view.cac}
                targetCents={metrics.data ? calculateTargetCAC(metrics.data.metrics.ltv.cents) : 0}
                isOpen={to !== range.to}
              />
            )}
          </PanelBlock>
        )}
      </div>
    </>
  )
}
