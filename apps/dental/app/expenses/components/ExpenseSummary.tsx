'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, CalendarRange, Receipt, TrendingUp } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { SummaryCards } from '@/components/ui/summary-cards'
import { useFilteredSummary } from '@/hooks/use-filtered-summary'
import { expenseSummaryConfig } from '@/lib/calc/summary-configs'
import { formatCurrency } from '@/lib/money'
import type { ExpenseStats, ExpenseWithRelations } from '@/lib/types/expenses'

interface ExpenseSummaryProps {
  expenses: ExpenseWithRelations[]
  listLoading: boolean
  listFailed: boolean
  stats: ExpenseStats | null
  statsLoading: boolean
}

export function ExpenseSummary({ expenses, listLoading, listFailed, stats, statsLoading }: ExpenseSummaryProps) {
  const t = useTranslations('expenses')
  const { totalSpent, totalExpenses, recurringCount } = useFilteredSummary(expenses, expenseSummaryConfig)

  // Zero, or a plan without configuring, would be false while the answer does not arrive
  const unknown = (loading: boolean): ReactNode => (loading ? <Skeleton className="h-8 w-32" /> : '-')
  const listKnown = !listLoading && !listFailed
  const plan = stats?.vs_fixed_costs

  const planCard = plan && plan.configured === false
    ? {
        label: t('summary.planNotConfiguredTitle'),
        value: t('summary.planNotConfiguredValue'),
        subtitle: t('summary.planNotConfiguredSubtitle'),
        icon: AlertTriangle,
        color: 'warning' as const,
      }
    : {
        label: t('summary.varianceTitle'),
        value: plan ? formatCurrency(plan.variance) : unknown(statsLoading),
        subtitle: plan
          ? plan.variance_percentage === null
            ? t('summary.varianceNoReference')
            : t('summary.varianceSubtitle', { percentage: Math.abs(plan.variance_percentage) })
          : undefined,
        icon: TrendingUp,
        color: !plan ? ('default' as const) : plan.variance > 0 ? ('danger' as const) : ('success' as const),
      }

  return (
    <SummaryCards
      columns={3}
      cards={[
        {
          label: t('summary.totalSpentTitle'),
          value: listKnown ? formatCurrency(totalSpent) : unknown(listLoading),
          subtitle: listKnown ? t('summary.totalSpentSubtitle', { count: totalExpenses }) : undefined,
          icon: Receipt,
          color: 'primary',
        },
        planCard,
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
