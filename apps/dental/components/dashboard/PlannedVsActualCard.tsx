'use client'

import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import { Progress } from '@/components/ui/progress'
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert'
import { TrendingUp, TrendingDown, AlertTriangle, CheckCircle2, Clock, Info, Minus, Receipt } from 'lucide-react'
import { cn } from '@/lib/utils'
import type { PlannedVsActualData } from '@/hooks/use-planned-vs-actual'
import { usePanelCurrency } from './panel/PanelCurrency'
import type { PeriodRange } from './panel/panel-period'
import { buildPlannedRows, categoryMessage, type PlannedRow } from './panel/planned-rows'
import { BADGE_TONES } from './panel/tones'
import { TOUCH_BUTTON } from './panel/touch'

interface PlannedVsActualCardProps {
  data: PlannedVsActualData
  range: PeriodRange
  /** The period begins after today. */
  isUpcoming?: boolean
  /** The person may see the list of expenses, where a missing payment is written down. */
  canOpenExpenses?: boolean
}

const OUTCOMES = {
  over: { icon: AlertTriangle, tone: 'text-amber-600', badge: 'bad', title: 'overBudget', hint: 'overBudgetHint' },
  // Spending less is almost always a payment that nobody wrote down, so it is not good news
  under: { icon: Receipt, tone: 'text-muted-foreground', badge: 'neutral', title: 'underBudget', hint: 'underBudgetHint' },
  onTrack: { icon: CheckCircle2, tone: 'text-muted-foreground', badge: 'info', title: 'onTrack', hint: null },
  open: { icon: Clock, tone: 'text-muted-foreground', badge: 'neutral', title: 'periodOpen', hint: 'periodOpenHint' },
  partial: { icon: Clock, tone: 'text-muted-foreground', badge: 'neutral', title: 'partialMonth', hint: 'partialMonthHint' },
} as const

export function PlannedVsActualCard({
  data, range, isUpcoming = false, canOpenExpenses = false,
}: PlannedVsActualCardProps) {
  const t = useTranslations('dashboard.plannedVsActual')
  const tAll = useTranslations()
  const tPanel = useTranslations('dashboardComponents.panel')
  const { format, formatPercent } = usePanelCurrency()

  const variance = data.total_variance_cents
  // Any day over the plan of the month is an excess, but less only says something with all its days
  const result = variance > 0
    ? 'over'
    : variance === 0 ? 'onTrack' : data.coverage === 'whole' ? 'under' : data.coverage as 'open' | 'partial'
  const { icon: StatusIcon, ...outcome } = OUTCOMES[result]
  // Before it begins nothing is spent, and "-100%" would read as a result
  const hasNoResult = isUpcoming && variance < 0

  const varianceColor = (cents: number) => {
    if (cents > 0) return 'text-red-700 dark:text-red-400'
    return cents === 0 ? 'text-muted-foreground' : 'text-foreground'
  }
  const planOf = t('planned', { months: data.planned_months })
  const difference = { amount: format(Math.abs(variance)) }
  const signed = (cents: number) => `${cents > 0 ? '+' : ''}${format(cents)}`
  const rows = buildPlannedRows(data.category_breakdown)

  const actualPercentage = data.total_planned_cents > 0
    ? Math.min((data.total_actual_cents / data.total_planned_cents) * 100, 100)
    : data.total_actual_cents > 0 ? 100 : 0

  const rowName = (row: PlannedRow) => {
    if (!row.category) return t('otherCategories', { count: row.categories })
    const message = categoryMessage(row.category)
    return message ? tAll(message) : row.category
  }

  return (
    <Card className="overflow-hidden">
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <div className="flex flex-col justify-between gap-2 sm:flex-row sm:items-center">
          <div className="space-y-1">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <StatusIcon className={cn('h-4 w-4 shrink-0 sm:h-5 sm:w-5', outcome.tone)} aria-hidden="true" />
              {t('title')}
            </CardTitle>
            <CardDescription className="text-xs sm:text-sm">{t('subtitle')}</CardDescription>
          </div>
          {!hasNoResult && (
            <Badge
              variant="outline"
              className={cn('gap-1 self-start tabular-nums sm:self-auto', BADGE_TONES[outcome.badge])}
            >
              {data.total_variance_pct === null
                ? t('noReference')
                : `${data.total_variance_pct > 0 ? '+' : ''}${formatPercent(data.total_variance_pct, 1)}`}
            </Badge>
          )}
        </div>
      </CardHeader>

      <CardContent className="space-y-4 p-4 pt-0 sm:space-y-6 sm:p-6 sm:pt-0">
        {rows.length === 0 ? (
          <p className="py-4 text-center text-xs text-muted-foreground sm:text-sm">{t('noData')}</p>
        ) : (
          <>
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="min-w-0 text-muted-foreground">
                  {planOf}
                  <span className="block text-xs">{t('plannedNote')}</span>
                </span>
                <span className="font-medium tabular-nums">{format(data.total_planned_cents)}</span>
              </div>

              <Progress
                value={actualPercentage}
                className={cn('h-2', result === 'over' && '[&>div]:bg-red-600')}
                aria-hidden="true"
              />

              <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                <span className="text-muted-foreground">{t('actual')}</span>
                <span className={cn('font-semibold tabular-nums', varianceColor(variance))}>
                  {format(data.total_actual_cents)}
                </span>
              </div>

              <div className="flex items-center justify-between gap-2 border-t pt-2">
                <span className="text-xs font-medium sm:text-sm">{t('variance')}</span>
                <span className={cn('text-sm font-bold tabular-nums sm:text-base', varianceColor(variance))}>
                  {signed(variance)}
                </span>
              </div>
            </div>

            <Alert variant={result === 'over' ? 'destructive' : 'default'}>
              <Info className="h-4 w-4" aria-hidden="true" />
              <AlertTitle className="text-xs font-medium leading-snug sm:text-sm">
                {hasNoResult ? tPanel('periodUpcoming') : t(outcome.title, difference)}
              </AlertTitle>
              {outcome.hint && !hasNoResult && (
                <AlertDescription className="text-xs">{t(outcome.hint, difference)}</AlertDescription>
              )}
              {result === 'under' && !hasNoResult && canOpenExpenses && (
                <div className="pt-3">
                  <Button asChild variant="outline" size="sm" className={TOUCH_BUTTON}>
                    <Link href={`/expenses?from=${range.from}&to=${range.to}`}>{t('seeExpenses')}</Link>
                  </Button>
                </div>
              )}
            </Alert>

            <div className="space-y-2">
              <h4 className="text-xs font-medium text-muted-foreground sm:text-sm">{t('varianceByCategory')}</h4>
              <ul className="space-y-2">
                {rows.map((row) => {
                  const VarianceIcon = row.varianceCents > 0 ? TrendingUp : row.varianceCents < 0 ? TrendingDown : Minus
                  return (
                    <li
                      key={row.category || 'rest'}
                      className="rounded-lg bg-muted/50 p-2 transition-colors hover:bg-muted"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-x-2 text-xs sm:text-sm">
                        <span className="flex min-w-0 items-center gap-2">
                          <VarianceIcon
                            className={cn('h-3 w-3 shrink-0', varianceColor(row.varianceCents))}
                            aria-hidden="true"
                          />
                          <span className="min-w-0 break-words">{rowName(row)}</span>
                        </span>
                        <span className={cn('ml-auto whitespace-nowrap font-medium tabular-nums', varianceColor(row.varianceCents))}>
                          {signed(row.varianceCents)}
                        </span>
                      </div>
                      <p className="pl-5 text-xs tabular-nums text-muted-foreground">
                        <span className="sr-only">{planOf}</span>{' '}
                        <span>{format(row.plannedCents)}</span>{' '}
                        <span aria-hidden="true">→</span>{' '}
                        <span className="sr-only">{t('actual')}</span>{' '}
                        <span>{format(row.actualCents)}</span>
                      </p>
                    </li>
                  )
                })}
              </ul>
            </div>
          </>
        )}
      </CardContent>
    </Card>
  )
}
