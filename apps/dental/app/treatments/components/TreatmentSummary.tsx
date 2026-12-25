'use client'

import type { ComponentProps } from 'react'
import { useTranslations } from 'next-intl'
import { Activity, CreditCard, DollarSign, FileText } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { detectPreset, type DateRange } from '@/components/ui/smart-filters'
import { SummaryCards } from '@/components/ui/summary-cards'
import type { OwedTotals, TreatmentTotals } from '@/convex/treatmentList'
import { formatCurrency } from '@/lib/money'

type Cards = ComponentProps<typeof SummaryCards>['cards']

interface TreatmentSummaryProps {
  /** Of the list with its filters. Missing for who may not see the reports, who only reads what is owed */
  filtered: TreatmentTotals | undefined
  /** Of every treatment: what is owed does not depend on the filters */
  overall: OwedTotals
  dates: DateRange
  hasFilters: boolean
  /** The numbers are not here yet. A zero would read as a real one */
  loading: boolean
}

export function TreatmentSummary({ filtered, overall, dates, hasFilters, loading }: TreatmentSummaryProps) {
  const t = useTranslations()
  const preset = dates.from || dates.to ? detectPreset(dates) : 'allTime'
  const periodLabel = preset === 'allTime'
    ? undefined
    : t(`filters.datePresets.${preset === 'custom' ? 'customRange' : preset}`)
  const show = (value: string) => loading
    ? <Skeleton className="h-7 w-24" />
    // Five cards in a row leave no room in a laptop for the size of the others, and a million was cut
    : <span className="xl:text-xl 2xl:text-2xl">{value}</span>

  const ofReports: Cards = filtered ? [
    {
      label: t('treatments.summary.totalRevenue'),
      value: show(formatCurrency(filtered.totalRevenue)),
      subtitle: t('treatments.summary.completedNotRefunded'),
      periodLabel,
      icon: DollarSign,
      color: 'primary',
    },
    {
      label: t('treatments.summary.totalTreatments'),
      value: show(String(filtered.totalTreatments)),
      subtitle: t('treatments.summary.excludingCancelled'),
      periodLabel,
      icon: FileText,
      color: 'success',
    },
    {
      label: t('treatments.summary.finishedRate'),
      value: show(`${filtered.completionRate.toFixed(1)}%`),
      subtitle: loading ? undefined : `${filtered.completedTreatments}/${filtered.totalTreatments}`,
      periodLabel,
      icon: Activity,
      color: 'info',
    },
    {
      label: t('treatments.summary.averagePrice'),
      value: show(formatCurrency(filtered.averagePrice)),
      subtitle: t('treatments.summary.perTreatment'),
      periodLabel,
      icon: DollarSign,
      color: 'warning',
    },
  ] : []

  return (
    <SummaryCards
      columns={filtered ? 5 : 3}
      cards={[
        ...ofReports,
        {
          label: t('treatments.summary.accountsReceivable'),
          value: show(formatCurrency(overall.pendingBalanceCents)),
          subtitle: loading
            ? undefined
            : t(`treatments.summary.${overall.bookedBalanceCents > 0 ? 'owedAndBooked' : 'treatmentsWithBalance'}`, {
              count: overall.treatmentsWithBalance,
              amount: formatCurrency(overall.bookedBalanceCents),
            }),
          // The other cards follow the filters, and next to them this number would seem to follow them too
          periodLabel: hasFilters ? t('treatments.summary.ignoresFilters') : undefined,
          icon: CreditCard,
          color: 'danger',
        },
      ]}
    />
  )
}
