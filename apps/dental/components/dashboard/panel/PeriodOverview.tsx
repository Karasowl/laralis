'use client'

import { memo } from 'react'
import { Skeleton } from '@/components/ui/skeleton'
import { detectPreset } from '@/components/ui/smart-filters'
import type { PlannedVsActualData } from '@/hooks/use-planned-vs-actual'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import type { ReportsKpis } from '@/hooks/use-reports'
import type { ComparedPeriods } from '@/lib/calc/comparison'
import { BusinessMetricsGrid } from '../BusinessMetricsGrid'
import { EarningsCard } from '../EarningsCard'
import { PlannedVsActualCard } from '../PlannedVsActualCard'
import { PriceCheckCard } from '../PriceCheckCard'
import type { ChartGranularity } from '../RevenueChart'
import { GoalSection } from './GoalSection'
import { KpiCards } from './KpiCards'
import { lazyPiece } from './LazyPiece'
import { PanelBlock } from './PanelBlock'
import { PanelError } from './PanelNotices'
import { BusinessMetricsSkeleton, ChartsSkeleton, GOAL_HEIGHT, TWO_COLUMNS } from './PanelSkeletons'
import { MIN_TREATMENTS_FOR_TICKET } from './monthly-goal'
import {
  isCurrentCalendarMonth,
  isFinishedPeriod,
  isUpcomingPeriod,
  periodLabelFor,
  type PeriodRange,
} from './panel-period'
import type { ServiceMetric } from './service-slices'
import { useBreakEvenNumbers, type BreakEven } from './use-break-even'
import type { PanelAccess } from './use-panel-access'
import { usePanelQuery, type PanelQuery } from './use-panel-query'
import { usePeriodNumbers } from './use-period-numbers'

// The charts weigh more than the rest of the panel. The page downloads them ahead, and the numbers do not wait for them
const OverviewCharts = memo(lazyPiece(
  () => import('./OverviewCharts').then((module) => module.OverviewCharts),
  <ChartsSkeleton />
))

interface ServicePrice {
  price_cents?: number | null
  is_active?: boolean | null
}

interface PeriodOverviewProps {
  clinicId: string
  range: PeriodRange
  comparison: ComparedPeriods | null
  granularity: ChartGranularity
  onGranularityChange: (granularity: ChartGranularity) => void
  serviceMetric: ServiceMetric
  onServiceMetricChange: (metric: ServiceMetric) => void
  access: PanelAccess
  breakEven: BreakEven
  /** Drawn above the numbers, which wait for it so it does not push them down. */
  above: PanelQuery<unknown>
}

/** Everything in the summary that belongs to the chosen period. */
export function PeriodOverview({
  clinicId, range, comparison, granularity, onGranularityChange, serviceMetric, onServiceMetricChange,
  access, breakEven, above,
}: PeriodOverviewProps) {
  const isMonth = isCurrentCalendarMonth(range)
  const isFinished = isFinishedPeriod(range)
  const isUpcoming = isUpcomingPeriod(range)
  // Next to any other period, one that has not started always loses 100%
  const compared = isUpcoming ? null : comparison

  const numbers = usePeriodNumbers(clinicId, range, access)
  // The cards count the whole period, and the comparison only the days that went by
  const comparedNumbers = {
    current: usePeriodNumbers(clinicId, compared?.current, access),
    previous: usePeriodNumbers(clinicId, compared?.previous, access),
  }
  const { revenue, expenses, patients } = numbers

  const analytics = `clinic_id=${clinicId}&start_date=${range.from}&end_date=${range.to}`
  const refresh = { autoRefresh: true }
  const profit = usePanelQuery<ProfitAnalysisData>(`/api/analytics/profit-analysis?${analytics}`, refresh)
  const planned = usePanelQuery<PlannedVsActualData>(`/api/analytics/planned-vs-actual?${analytics}`, refresh)
  const summary = usePanelQuery<{ data: { kpis: ReportsKpis } }>(
    `/api/reports/summary?clinicId=${clinicId}&from=${range.from}&to=${range.to}`,
    refresh
  )

  // With few treatments the patients to see are planned with the prices of the catalog
  const treatmentCount = summary.data?.data.kpis.treatmentCount ?? MIN_TREATMENTS_FOR_TICKET
  const needsPrices = access.breakEven && access.services && !isFinished && treatmentCount < MIN_TREATMENTS_FOR_TICKET
  const services = usePanelQuery<ServicePrice[]>(
    needsPrices ? `/api/services?clinicId=${clinicId}` : null,
    { ...refresh, hasNoCard: true }
  )
  const servicePricesCents = (services.data ?? [])
    .filter((service) => service.is_active !== false)
    .map((service) => Number(service.price_cents) || 0)

  const costs = useBreakEvenNumbers(breakEven.answers, range, revenue.data)

  // Without internet every piece fails at once, and one notice says it better than eight
  if ([revenue, expenses, profit, planned, summary].every((query) => query.failed)) {
    const every = [numbers, comparedNumbers.current, comparedNumbers.previous].flatMap((some) => Object.values(some))
    const all = [above, breakEven, profit, planned, summary, ...every]
    return <PanelError onRetry={() => all.filter((query) => query.failed).forEach((query) => query.retry())} />
  }

  return (
    <>
      {breakEven.failed && <PanelError onRetry={breakEven.retry} />}

      {access.breakEven && isMonth && !breakEven.failed && (
        above.loading || breakEven.loading || (costs && revenue.loading)
          ? <Skeleton className={GOAL_HEIGHT} />
          : costs && revenue.data && (
            <GoalSection
              clinicId={clinicId}
              numbers={costs}
              goalCents={breakEven.goalCents}
              onGoalSaved={access.editGoal ? breakEven.setGoalCents : undefined}
              currentRevenueCents={revenue.data.data.total_cents}
            />
          )
      )}

      <KpiCards
        range={range}
        numbers={numbers}
        comparedNumbers={comparedNumbers}
        comparison={compared}
        period={periodLabelFor(detectPreset(range))}
        above={above}
      />

      <PanelBlock query={profit} skeleton={<Skeleton className="h-44" />}>
        {(data) => (
          <EarningsCard data={data} range={range} canOpen={{ treatments: access.treatments, expenses: access.expenses }} />
        )}
      </PanelBlock>

      {access.breakEven && !breakEven.failed && (
        <PanelBlock query={summary} skeleton={<BusinessMetricsSkeleton />}>
          {({ data: { kpis } }) => (
            // What each visit leaves comes from the profit
            !costs || revenue.loading || patients.loading || services.loading || profit.loading ? <BusinessMetricsSkeleton /> : revenue.data && (
              <BusinessMetricsGrid
                costs={costs}
                averageTicketCents={kpis.avgTreatmentValue}
                billedRevenueCents={profit.data?.billed_revenue_cents}
                completedTreatments={kpis.treatmentCount}
                servicePricesCents={servicePricesCents}
                currentRevenueCents={revenue.data.data.total_cents}
                isFinished={isFinished}
                isUpcoming={isUpcoming}
                isMonth={isMonth}
                visits={patients.data?.patients.visits}
                patientsPerDay={kpis.avgPatientsPerDay}
                newPatientsPerDay={kpis.avgNewPatientsPerDay}
                newPatients={patients.data?.patients.new}
              />
            )
          )}
        </PanelBlock>
      )}

      <div className={TWO_COLUMNS}>
        {profit.loading && <Skeleton className="h-[620px]" />}
        {profit.data && <PriceCheckCard data={profit.data} isFinished={isFinished} />}
        <PanelBlock query={planned} skeleton={<Skeleton className="h-[620px]" />}>
          {(data) => <PlannedVsActualCard data={data} range={range} isUpcoming={isUpcoming} canOpenExpenses={access.expenses} />}
        </PanelBlock>
      </div>

      <OverviewCharts
        clinicId={clinicId}
        range={range}
        granularity={granularity}
        onGranularityChange={onGranularityChange}
        serviceMetric={serviceMetric}
        onServiceMetricChange={onServiceMetricChange}
      />
    </>
  )
}
