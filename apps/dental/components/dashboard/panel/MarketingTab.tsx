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
import { AcquisitionTrendsChart } from '../marketing/AcquisitionTrendsChart'
import { AdVerdictCard } from '../marketing/AdVerdictCard'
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
  // One answer for the verdict, the table and the chart, so they cannot disagree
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

  /** Asks again for what a change in the spending moves, with the numbers on screen meanwhile. */
  // eslint-disable-next-line @typescript-eslint/no-unused-vars -- waits for the button of the table
  const refreshSpend = () => Promise.all([metrics, campaigns, cac].map((item) => item.refresh()))

  const shown = campaignsOfPeriod(campaigns.data?.data ?? [])
  const isNew = campaigns.data?.data.length === 0
  const isOpen = to !== range.to
  const totals = totalCampaigns(shown, campaigns.data?.summary.withoutCampaignCents)

  return (
    <>
      {campaigns.loading || metrics.loading ? <Skeleton className="h-[28rem] sm:h-80" /> : campaigns.data && (
        // When the campaigns fail, the table below says so and has the button to try again
        <AdVerdictCard
          results={{
            spendCents: totals.investmentCents,
            revenueCents: totals.revenueCents,
            campaignPatients: campaigns.data.summary.totalPatientsCount,
            newPatients: metrics.data?.rawData.newPatientsCount ?? 0,
            hasCampaigns: !isNew,
          }}
          isOpen={isOpen}
        />
      )}

      <PanelBlock
        query={metrics}
        skeleton={
          <div className={MARKETING_GRID}>
            {[1, 2, 3, 4].map((item) => <Skeleton key={item} className="h-44" />)}
          </div>
        }
      >
        {(data) => <MarketingMetrics data={data} />}
      </PanelBlock>

      {/* To link spending from the table: clinicId, period={{ from, to }} and onSpendChanged={refreshSpend} */}
      <PanelBlock query={campaigns} skeleton={<Skeleton className="h-96" />}>
        {({ summary }) => (
          <MarketingROITable campaigns={shown} withoutCampaignCents={summary.withoutCampaignCents} isNew={isNew} />
        )}
      </PanelBlock>

      <PanelBlock query={acquisition} skeleton={<Skeleton className="h-96" />}>
        {({ growth }) => view.acquisition && (
          <AcquisitionTrendsChart view={view.acquisition} growth={growth} isOpen={isOpen} />
        )}
      </PanelBlock>

      <div className={TWO_COLUMNS}>
        {campaigns.loading && <Skeleton className="h-[480px]" />}
        {campaigns.data && <ChannelROIChart campaigns={shown} isNew={isNew} />}
        {cac.data && metrics.loading ? <Skeleton className="h-[480px]" /> : (
          <PanelBlock query={cac} skeleton={<Skeleton className="h-[480px]" />}>
            {({ summary }) => view.cac && (
              <CACTrendChart
                view={view.cac}
                averageCents={summary.hasHistory ? summary.averageCACCents : 0}
                isOpen={isOpen}
              />
            )}
          </PanelBlock>
        )}
      </div>
    </>
  )
}
