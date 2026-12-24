'use client'

import { useTranslations } from 'next-intl'
import { TrendingUp, TrendingDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from './panel/PanelCurrency'

interface ComparisonIndicatorProps {
  /** Null when the other period has nothing to compare with. */
  change: number | null
  trend: 'up' | 'down' | 'flat' | null
  comparisonType: 'previous' | 'last-year'
  lowerIsBetter?: boolean
  className?: string
}

export function ComparisonIndicator({
  change,
  trend,
  comparisonType,
  lowerIsBetter = false,
  className
}: ComparisonIndicatorProps) {
  const t = useTranslations('dashboard')
  const tMetrics = useTranslations('dashboardComponents.periodMetrics')
  const { formatPercent } = usePanelCurrency()
  const isLastYear = comparisonType === 'last-year'

  if (change === null || trend === null) {
    return (
      <p className={cn('text-xs text-muted-foreground', className)}>
        {isLastYear ? tMetrics('noLastYearData') : tMetrics('noPreviousData')}
      </p>
    )
  }

  const isFlat = trend === 'flat'
  const isPositive = lowerIsBetter ? trend === 'down' : trend === 'up'
  const colorClass = isFlat
    ? 'text-muted-foreground'
    : isPositive
      ? 'text-emerald-700 dark:text-emerald-400'
      : 'text-red-700 dark:text-red-400'

  return (
    <p className={cn('flex flex-wrap items-center gap-x-1 text-sm', colorClass, className)}>
      {trend === 'up' && <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />}
      {trend === 'down' && <TrendingDown className="h-4 w-4 shrink-0" aria-hidden="true" />}
      <span className="font-medium tabular-nums">
        {change > 0 ? '+' : ''}{formatPercent(change, 1)}
      </span>
      <span className="text-xs text-muted-foreground">
        {isLastYear ? t('vs_previous_year') : t('vs_previous_period')}
      </span>
    </p>
  )
}
