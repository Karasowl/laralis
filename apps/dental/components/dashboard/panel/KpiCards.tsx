'use client'

import { useTranslations } from 'next-intl'
import { Activity, DollarSign, Receipt, Users, type LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { compareValues } from '@/lib/calc/metrics'
import { ComparisonIndicator } from '../ComparisonIndicator'
import { MetricCard } from '../MetricCard'
import { usePanelCurrency } from './PanelCurrency'
import { PanelError } from './PanelNotices'
import type { PeriodLabel } from './panel-period'
import type { PanelComparison } from './use-panel-filters'
import type { PanelQuery } from './use-panel-query'
import type { PeriodNumbers } from './use-period-numbers'

/** Written in place of a number that the person has no permission to see. */
export const MASKED = '***'

export const KPI_GRID = 'grid gap-4 md:gap-6 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'

interface KpiProps<T> {
  title: string
  icon: LucideIcon
  color: string
  waiting: boolean
  current: PanelQuery<T>
  previous?: PanelQuery<T>
  comparisonType?: PanelComparison['type']
  lowerIsBetter?: boolean
  read: (data: T) => number
  format?: (value: number) => string
  note?: (data: T) => string
}

function Kpi<T>({
  title, icon, color, waiting, current, previous, comparisonType, lowerIsBetter, read, format, note,
}: KpiProps<T>) {
  const tCommon = useTranslations('common')
  const { data, failed } = current
  const isLoading = waiting || current.loading
  const number = data && read(data)
  const shown = number === null ? (failed ? tCommon('notAvailable') : MASKED) : format?.(number) ?? number

  return (
    <div className="flex h-full flex-col gap-2">
      <MetricCard
        className="flex-1"
        title={title}
        icon={icon}
        color={color}
        value={isLoading ? null : shown}
        subtitle={note && (isLoading ? null : data ? note(data) : undefined)}
      />
      {!isLoading && data && previous && comparisonType && (
        previous.data ? (
          <ComparisonIndicator
            {...compareValues(read(data), read(previous.data))}
            comparisonType={comparisonType}
            lowerIsBetter={lowerIsBetter}
            className="px-3"
          />
        ) : previous.loading && <Skeleton className="mx-3 h-5 w-32" />
      )}
    </div>
  )
}

interface KpiCardsProps {
  numbers: PeriodNumbers
  previousNumbers: PeriodNumbers
  comparison: PanelComparison | null
  period: PeriodLabel
  /** Drawn above the cards, which wait for it so it does not push them down. */
  above: PanelQuery<unknown>
}

export function KpiCards({ numbers, previousNumbers, comparison, period, above }: KpiCardsProps) {
  const t = useTranslations('dashboard')
  const tNav = useTranslations('navigation')
  const tPeriod = useTranslations('dashboardComponents.periodMetrics')
  const { format } = usePanelCurrency()

  const failed = [above, ...Object.values(numbers), ...Object.values(previousNumbers)].filter((query) => query.failed)
  const shared = { waiting: above.loading, comparisonType: comparison?.type }

  return (
    <>
      {failed.length > 0 && <PanelError onRetry={() => failed.forEach((query) => query.retry())} />}
      <div className={KPI_GRID}>
        <Kpi
          {...shared}
          title={tPeriod(`revenue.${period}`)}
          icon={DollarSign}
          color="text-green-600"
          current={numbers.revenue}
          previous={previousNumbers.revenue}
          read={({ data }) => data.total_cents}
          format={format}
        />
        <Kpi
          {...shared}
          title={tPeriod(`expenses.${period}`)}
          icon={Receipt}
          color="text-destructive"
          current={numbers.expenses}
          previous={previousNumbers.expenses}
          lowerIsBetter
          read={(data) => data.expenses.current}
          format={format}
        />
        <Kpi
          {...shared}
          title={t('attended_patients')}
          icon={Users}
          color="text-primary"
          current={numbers.patients}
          previous={previousNumbers.patients}
          read={(data) => data.patients.attended}
          note={(data) => tPeriod(`newPatients.${period}`, { count: data.patients.new })}
        />
        <Kpi
          {...shared}
          title={tNav('treatments')}
          icon={Activity}
          color="text-purple-600"
          current={numbers.treatments}
          previous={previousNumbers.treatments}
          read={(data) => data.treatments.total}
          note={(data) => tPeriod('completed', { count: data.treatments.completed })}
        />
      </div>
    </>
  )
}
