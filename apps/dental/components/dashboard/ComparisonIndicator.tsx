'use client'

import { useTranslations } from 'next-intl'
import { TrendingUp, TrendingDown } from 'lucide-react'
import { cn } from '@/lib/utils'
import { usePanelCurrency } from './panel/PanelCurrency'

interface ComparisonIndicatorProps {
  /** Null when the other period has nothing to compare with. */
  change: number | null
  trend: 'up' | 'down' | 'flat' | null
  /** Days of the other period, already written in the language of the screen. */
  dates: string
  /** The period goes by, so the change is not of the whole number next to it. */
  untilToday?: boolean
  lowerIsBetter?: boolean
  className?: string
}

export function ComparisonIndicator({
  change,
  trend,
  dates,
  untilToday = false,
  lowerIsBetter = false,
  className
}: ComparisonIndicatorProps) {
  const t = useTranslations('dashboardComponents.periodMetrics')
  const { formatPercent } = usePanelCurrency()

  if (change === null || trend === null) {
    return (
      <p className={cn('text-xs text-muted-foreground', className)}>
        {t('nothingToCompare', { dates })}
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
        {t(untilToday ? 'comparedUntilToday' : 'comparedWith', { dates })}
      </span>
    </p>
  )
}
