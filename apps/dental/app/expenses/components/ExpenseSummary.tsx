'use client'

import type { ReactNode } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { AlertTriangle, CalendarRange, Receipt, TrendingUp } from 'lucide-react'
import { NoteLink } from '@/components/ui/note-link'
import { Skeleton } from '@/components/ui/skeleton'
import { SummaryCards } from '@/components/ui/summary-cards'
import { useFilteredSummary } from '@/hooks/use-filtered-summary'
import { expenseSummaryConfig } from '@/lib/calc/summary-configs'
import { formatCurrency } from '@/lib/money'
import type { ExpenseFilters, ExpenseStats, ExpenseWithRelations } from '@/lib/types/expenses'
import { spentPeriod } from './spent-period'

interface ExpenseSummaryProps {
  expenses: ExpenseWithRelations[]
  listLoading: boolean
  listFailed: boolean
  stats: ExpenseStats | null
  statsLoading: boolean
  /** Dates of the total */
  dates?: Pick<ExpenseFilters, 'start_date' | 'end_date'>
  /** A filter that is not of dates, or a search. The plan is always the one of the whole clinic. */
  isPartial?: boolean
  canSeeFixedCosts?: boolean
}

export function ExpenseSummary({
  expenses,
  listLoading,
  listFailed,
  stats,
  statsLoading,
  dates = {},
  isPartial = false,
  canSeeFixedCosts = true,
}: ExpenseSummaryProps) {
  const t = useTranslations('expenses')
  const locale = useLocale()
  const { totalSpent, totalExpenses, recurringCount } = useFilteredSummary(expenses, expenseSummaryConfig)

  // Zero, or a plan without configuring, would be false while the answer does not arrive
  const unknown = (loading: boolean): ReactNode => (loading ? <Skeleton className="h-8 w-32" /> : '-')
  const listKnown = !listLoading && !listFailed
  const period = spentPeriod(dates, locale)
  const plan = stats?.vs_fixed_costs
  const wholeClinic = isPartial ? ` ${t('summary.wholeClinic')}` : ''

  const planCard = () => {
    const card = { label: t('summary.planTitle'), icon: TrendingUp, color: 'default' as const }
    if (!plan) return { ...card, value: unknown(statsLoading) }
    if (plan.configured === false) {
      return {
        ...card,
        icon: AlertTriangle,
        color: 'warning' as const,
        value: (
          <>
            <p className="text-base">{t('summary.planMissing')}</p>
            <p className="mt-2 text-xs font-normal text-muted-foreground">
              {t('summary.planMissingHelp')}
              {canSeeFixedCosts && <> <NoteLink href="/fixed-costs">{t('summary.planMissingLink')}</NoteLink></>}
            </p>
          </>
        ),
      }
    }
    // The dates can be from before the clinic had records
    if (plan.planned === 0) return { ...card, value: '-', subtitle: t('summary.planNotInDates') }
    const kind = plan.variance === 0 ? 'planEqual' : plan.variance > 0 ? 'planMore' : 'planLess'
    return {
      ...card,
      color: plan.variance > 0 ? ('danger' as const) : ('success' as const),
      value: t(`summary.${kind}`, { amount: formatCurrency(Math.abs(plan.variance)) }),
      subtitle: t('summary.planDetail', {
        actual: formatCurrency(plan.actual), planned: formatCurrency(plan.planned),
      }) + wholeClinic,
    }
  }

  return (
    <SummaryCards
      columns={3}
      cards={[
        {
          label: t(`summary.totalSpent.${period.key}`, period.days),
          value: listKnown ? formatCurrency(totalSpent) : unknown(listLoading),
          subtitle: listKnown
            ? t(isPartial ? 'summary.onlyFiltered' : 'summary.totalSpentSubtitle', { count: totalExpenses })
            : undefined,
          icon: Receipt,
          color: 'primary',
        },
        planCard(),
        {
          label: t('summary.recurringTitle'),
          value: listKnown ? recurringCount.toString() : unknown(listLoading),
          subtitle: t('summary.recurringSubtitle'),
          icon: CalendarRange,
          color: 'info',
        },
      ]}
    />
  )
}
