'use client'

import { useLocale, useTranslations } from 'next-intl'
import { Activity, DollarSign, Receipt, Users, type LucideIcon } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import type { ComparedPeriods } from '@/lib/calc/comparison'
import { compareValues } from '@/lib/calc/metrics'
import { ComparisonIndicator } from '../ComparisonIndicator'
import { MetricCard } from '../MetricCard'
import { usePanelCurrency } from './PanelCurrency'
import { PanelError } from './PanelNotices'
import type { PeriodLabel, PeriodRange } from './panel-period'
import { formatComparedPeriod } from './period-text'
import type { PanelQuery } from './use-panel-query'
import type { PeriodNumbers, TreatmentsAnswer } from './use-period-numbers'

/** Written in place of a number that the person has no permission to see. */
export const MASKED = '***'

export const KPI_GRID = 'grid gap-4 md:gap-6 grid-cols-1 sm:grid-cols-2 xl:grid-cols-4'

/** The route also sends the ones that were booked and nobody has closed yet. */
type TreatmentsWithPending = TreatmentsAnswer & { treatments: { pending: number } }

interface KpiProps<T> {
  title: string
  icon: LucideIcon
  color: string
  waiting: boolean
  current: PanelQuery<T>
  /** The two sides of the comparison, which does not look at the days to come. */
  compared: [PanelQuery<T>, PanelQuery<T>]
  comparison: { dates: string; untilToday: boolean } | null
  lowerIsBetter?: boolean
  read: (data: T) => number
  format?: (value: number) => string
  note?: (data: T) => string
}

function Kpi<T>({
  title, icon, color, waiting, current, compared: [soFar, previous], comparison, lowerIsBetter, read, format, note,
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
      {!isLoading && data && comparison && (
        soFar.data && previous.data ? (
          <ComparisonIndicator
            {...compareValues(read(soFar.data), read(previous.data))}
            {...comparison}
            lowerIsBetter={lowerIsBetter}
            className="px-3"
          />
        ) : (soFar.loading || previous.loading) && <Skeleton className="mx-3 h-5 w-32" />
      )}
    </div>
  )
}

interface KpiCardsProps {
  range: PeriodRange
  numbers: PeriodNumbers
  /** The numbers of each side of the comparison, which ask for nothing without one. */
  comparedNumbers: { current: PeriodNumbers; previous: PeriodNumbers }
  comparison: ComparedPeriods | null
  period: PeriodLabel
  /** Drawn above the cards, which wait for it so it does not push them down. */
  above: PanelQuery<unknown>
}

export function KpiCards({ range, numbers, comparedNumbers, comparison, period, above }: KpiCardsProps) {
  const locale = useLocale()
  const t = useTranslations('dashboard')
  const tPeriod = useTranslations('dashboardComponents.periodMetrics')
  const { format } = usePanelCurrency()

  const { current, previous } = comparedNumbers
  const failed = [above, ...[numbers, current, previous].flatMap((all) => Object.values(all))].filter((query) => query.failed)
  const shared = {
    waiting: above.loading,
    comparison: comparison && {
      dates: formatComparedPeriod(comparison.previous, comparison.current, locale),
      untilToday: comparison.current.to !== range.to,
    },
  }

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
          compared={[current.revenue, previous.revenue]}
          read={({ data }) => data.total_cents}
          format={format}
          note={() => tPeriod('byTreatmentDate')}
        />
        <Kpi
          {...shared}
          title={tPeriod(`expenses.${period}`)}
          icon={Receipt}
          color="text-destructive"
          current={numbers.expenses}
          compared={[current.expenses, previous.expenses]}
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
          compared={[current.patients, previous.patients]}
          read={(data) => data.patients.attended}
          note={(data) => tPeriod(`newPatients.${period}`, { count: data.patients.new })}
        />
        <Kpi
          {...shared}
          title={tPeriod('treatmentsDone')}
          icon={Activity}
          color="text-purple-600"
          current={numbers.treatments as PanelQuery<TreatmentsWithPending>}
          compared={[current.treatments, previous.treatments] as [PanelQuery<TreatmentsWithPending>, PanelQuery<TreatmentsWithPending>]}
          read={(data) => data.treatments.completed}
          note={(data) => (data.treatments.pending > 0 ? tPeriod('treatmentsOpen', { count: data.treatments.pending }) : '')}
        />
      </div>
    </>
  )
}
