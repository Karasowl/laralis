'use client'

import type { ComponentProps } from 'react'
import { useTranslations } from 'next-intl'
import { CalendarClock, CreditCard, DollarSign, FileText } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { detectPreset, type DateRange } from '@/components/ui/smart-filters'
import { SummaryCards } from '@/components/ui/summary-cards'
import type { OwedTotals, TreatmentTotals } from '@/convex/treatmentList'
import { formatCurrency } from '@/lib/money'
import type { TreatmentTypeFilter } from '../list-query'

type Cards = ComponentProps<typeof SummaryCards>['cards']

interface TreatmentSummaryProps {
  /** Of the list with its filters. Missing for who may not see the reports, who only reads what is owed */
  filtered: TreatmentTotals | undefined
  /** Of every treatment: what is owed does not depend on the filters */
  overall: OwedTotals
  /** The tab of the list. Nothing is done yet among the appointments */
  type: TreatmentTypeFilter
  dates: DateRange
  hasFilters: boolean
  /** The numbers are not here yet. A zero would read as a real one */
  loading: boolean
  /** Lists the appointments whose day passed and that are still open */
  onShowUnclosed: () => void
}

export function TreatmentSummary({
  filtered,
  overall,
  type,
  dates,
  hasFilters,
  loading,
  onShowUnclosed,
}: TreatmentSummaryProps) {
  const t = useTranslations()
  const preset = dates.from || dates.to ? detectPreset(dates) : 'allTime'
  const periodLabel = preset === 'allTime'
    ? undefined
    : t(`filters.datePresets.${preset === 'custom' ? 'customRange' : preset}`)
  const show = (value: string) => loading
    ? <Skeleton className="h-7 w-24" />
    // Five cards in a row leave no room in a laptop for the size of the others, and a million was cut
    : <span className="xl:text-xl 2xl:text-2xl">{value}</span>

  const isAhead = type === 'appointments'
  // With nothing done these are zeros, and an agenda full of appointments would read as a loss
  const hasDone = !isAhead && (loading || (filtered?.successfulTreatments ?? 0) > 0)
  // Missing when the server does not count them yet
  const unclosed = overall.openPastAppointments
  // What is said of every treatment, next to cards that follow the filters
  const ignoresFilters = hasFilters ? t('treatments.summary.ignoresFilters') : undefined

  const ofReports: Cards = filtered ? [
    ...(hasDone ? [{
      label: t('treatments.summary.doneValue'),
      value: show(formatCurrency(filtered.totalRevenue)),
      subtitle: t('treatments.summary.doneValueNote'),
      periodLabel,
      icon: DollarSign,
      color: 'primary' as const,
    }] : []),
    {
      label: t(`treatments.summary.${isAhead ? 'upcoming' : 'totalTreatments'}`),
      value: show(String(filtered.totalTreatments)),
      subtitle: isAhead ? undefined : t('treatments.summary.doneAndAhead'),
      periodLabel,
      icon: FileText,
      color: 'success',
    },
    ...(hasDone ? [{
      label: t('treatments.summary.averagePrice'),
      value: show(formatCurrency(filtered.averagePrice)),
      periodLabel,
      icon: DollarSign,
      color: 'warning' as const,
    }] : []),
    ...(loading || unclosed !== undefined ? [{
      label: t('treatments.summary.unclosed'),
      value: show(String(unclosed)),
      subtitle: loading ? undefined : t('treatments.summary.unclosedNote', { count: unclosed ?? 0 }),
      periodLabel: ignoresFilters,
      icon: CalendarClock,
      color: 'info' as const,
      onClick: !loading && unclosed ? onShowUnclosed : undefined,
    }] : []),
  ] : []

  return (
    <SummaryCards
      columns={ofReports.length === 4 ? 5 : ofReports.length === 3 ? 4 : 3}
      cards={[
        ...ofReports,
        {
          label: t('treatments.summary.owedToYou'),
          value: show(formatCurrency(overall.pendingBalanceCents)),
          subtitle: loading
            ? undefined
            : t(`treatments.summary.${overall.bookedBalanceCents > 0 ? 'owedAndBooked' : 'owedFor'}`, {
              count: overall.treatmentsWithBalance,
              amount: formatCurrency(overall.bookedBalanceCents),
            }),
          periodLabel: ignoresFilters,
          icon: CreditCard,
          color: 'danger',
        },
      ]}
    />
  )
}
