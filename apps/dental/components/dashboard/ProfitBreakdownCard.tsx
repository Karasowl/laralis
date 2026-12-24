'use client'

import type { ReactNode } from 'react'
import { useTranslations } from 'next-intl'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Badge } from '@/components/ui/badge'
import {
  DollarSign,
  TrendingUp,
  TrendingDown,
  Minus,
  Package,
  Building2,
  Calculator,
  Receipt,
} from 'lucide-react'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { cn } from '@/lib/utils'
import { HelpTip } from './panel/HelpTip'
import { usePanelCurrency } from './panel/PanelCurrency'

interface ProfitBreakdownCardProps {
  data: ProfitAnalysisData
  /** Its costs are the ones of all its days, not only of those until today. */
  isFinished?: boolean
  /** The period begins after today, so its costs are planned and nothing happened yet. */
  isUpcoming?: boolean
}

type LineKind = 'income' | 'cost' | 'net' | 'gross' | 'theoretical'

interface BreakdownLineProps {
  label: string
  subtitle?: string
  amountCents: number
  icon: ReactNode
  help?: string
  kind: LineKind
}

const TOTAL_STYLES: Record<string, { icon: string; amount: string }> = {
  net: { icon: 'bg-emerald-100 dark:bg-emerald-950/50', amount: 'text-emerald-700 dark:text-emerald-400' },
  gross: { icon: 'bg-slate-100 dark:bg-slate-800/50', amount: 'text-slate-700 dark:text-slate-300' },
  theoretical: { icon: 'bg-blue-100 dark:bg-blue-950/50', amount: 'text-blue-700 dark:text-blue-400' },
}
const LOSS_STYLE = { icon: 'bg-red-100 dark:bg-red-950/50', amount: 'text-red-700 dark:text-red-400' }

function BreakdownLine({ label, subtitle, amountCents, icon, help, kind }: BreakdownLineProps) {
  const { format } = usePanelCurrency()
  const isCost = kind === 'cost'
  const isTotal = kind in TOTAL_STYLES
  const totalStyle = amountCents < 0 ? LOSS_STYLE : TOTAL_STYLES[kind]

  return (
    <div className={cn(
      // The amount goes below the name when both do not fit in the same line
      'flex flex-wrap items-center justify-between gap-x-2 gap-y-1 rounded-lg px-3 py-2.5 transition-colors',
      isTotal ? 'border-2 border-primary/20 bg-muted/50' : 'hover:bg-muted/30'
    )}>
      <div className="flex min-w-0 flex-1 basis-36 items-center gap-3">
        <div className={cn(
          'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg',
          isTotal
            ? totalStyle.icon
            : isCost ? 'bg-red-100/50 dark:bg-red-950/30' : 'bg-emerald-100/50 dark:bg-emerald-950/30'
        )}>
          {icon}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-1.5">
            <span className={cn('min-w-0 break-words text-sm', isTotal ? 'font-semibold' : 'text-muted-foreground')}>
              {isCost && <span className="mr-1 text-red-600 dark:text-red-400" aria-hidden="true">−</span>}
              {label}
            </span>
            {help && <HelpTip label={label}>{help}</HelpTip>}
          </div>
          {subtitle && <p className="mt-0.5 text-xs text-muted-foreground">{subtitle}</p>}
        </div>
      </div>
      <span className={cn(
        'ml-auto shrink-0 font-mono tabular-nums',
        isTotal
          ? cn('text-base font-bold sm:text-lg', totalStyle.amount)
          : cn('text-sm sm:text-base', isCost ? 'text-red-700 dark:text-red-400' : 'text-foreground')
      )}>
        {format(isCost ? -amountCents : amountCents)}
      </span>
    </div>
  )
}

export function ProfitBreakdownCard({ data, isFinished = false, isUpcoming = false }: ProfitBreakdownCardProps) {
  const t = useTranslations('dashboardComponents.profitBreakdown')
  const { format } = usePanelCurrency()

  const { costs, profits } = data
  const netProfitCents = profits.real_profit_cents
  const hasMovement = data.revenue_cents !== 0 || costs.expenses_cents !== 0
  // Without movements the costs of the period would read as money that was earned
  const differenceCents = hasMovement && !isUpcoming ? netProfitCents - profits.theoretical_profit_cents : 0
  const hasConfiguredCosts = costs.variable_cents + costs.configured_fixed_cents + costs.depreciation_cents > 0

  const status = !hasMovement ? 'noMovement' : netProfitCents > 0 ? 'profitable' : netProfitCents < 0 ? 'losses' : 'breakEven'
  const StatusIcon = status === 'profitable' ? TrendingUp : status === 'losses' ? TrendingDown : Minus
  const statusColor = {
    profitable: 'text-emerald-700 dark:text-emerald-400',
    losses: 'text-red-700 dark:text-red-400',
    breakEven: 'text-amber-700 dark:text-amber-400',
    noMovement: 'text-muted-foreground',
  }[status]

  return (
    <Card className={cn(
      'border-2 transition-all',
      status === 'profitable' && 'border-emerald-200 dark:border-emerald-900/50',
      status === 'breakEven' && 'border-amber-200 dark:border-amber-900/50',
      status === 'losses' && 'border-red-200 dark:border-red-900/50'
    )}>
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
              <Calculator className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
              {t('title')}
            </CardTitle>
            <CardDescription className="mt-1 text-xs sm:text-sm">{t('description')}</CardDescription>
          </div>
          {data.revenue_cents > 0 && (
            <Badge variant="outline" className={cn('gap-1 border-current tabular-nums', statusColor)}>
              <StatusIcon className="h-3 w-3" aria-hidden="true" />
              {profits.real_margin_pct.toFixed(1)}% {t('margin')}
            </Badge>
          )}
        </div>
      </CardHeader>
      <CardContent className="space-y-1 p-4 pt-0 sm:p-6 sm:pt-0">
        {/* Money that came in and went out. Every total sits right under what it adds up. */}
        <BreakdownLine
          kind="income"
          label={t('revenue')}
          amountCents={data.revenue_cents}
          help={t('revenueTooltip')}
          icon={<DollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
        />
        <BreakdownLine
          kind="cost"
          label={t('expenses')}
          amountCents={costs.expenses_cents}
          icon={<Receipt className="h-4 w-4 text-red-500 dark:text-red-400" aria-hidden="true" />}
        />
        <BreakdownLine
          kind="net"
          label={t('realProfit')}
          subtitle={t('netProfitSubtitle')}
          amountCents={netProfitCents}
          help={t('netProfitTooltip')}
          icon={<StatusIcon className={cn('h-4 w-4', statusColor)} aria-hidden="true" />}
        />

        {/* What the completed treatments should leave with the configured costs */}
        {hasConfiguredCosts && (
          <>
            <div className="!my-3 border-t border-dashed border-muted-foreground/30" />
            <BreakdownLine
              kind="income"
              label={t('billed')}
              subtitle={data.accounts_receivable_cents > 0
                ? t('billedPending', { amount: format(data.accounts_receivable_cents) })
                : undefined}
              amountCents={data.billed_revenue_cents}
              icon={<DollarSign className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />}
            />
            <BreakdownLine
              kind="cost"
              label={t('variableCosts')}
              amountCents={costs.variable_cents}
              icon={<Package className="h-4 w-4 text-red-500 dark:text-red-400" aria-hidden="true" />}
            />
            <BreakdownLine
              kind="gross"
              label={t('grossProfit')}
              subtitle={t('grossProfitSubtitle')}
              amountCents={profits.gross_profit_cents}
              help={t('grossProfitTooltip')}
              icon={<TrendingUp className="h-4 w-4 text-slate-600 dark:text-slate-400" aria-hidden="true" />}
            />
            <BreakdownLine
              kind="cost"
              label={t('fixedCosts')}
              amountCents={costs.configured_fixed_cents}
              icon={<Building2 className="h-4 w-4 text-red-500 dark:text-red-400" aria-hidden="true" />}
            />
            {costs.depreciation_cents > 0 && (
              <BreakdownLine
                kind="cost"
                label={t('depreciation')}
                amountCents={costs.depreciation_cents}
                icon={<TrendingDown className="h-4 w-4 text-red-500 dark:text-red-400" aria-hidden="true" />}
              />
            )}
            <BreakdownLine
              kind="theoretical"
              label={t('theoreticalProfit')}
              subtitle={t(isFinished ? 'theoreticalProfitSubtitle' : 'theoreticalProfitUntilToday')}
              amountCents={profits.theoretical_profit_cents}
              help={t('theoreticalProfitTooltip')}
              icon={<Calculator className="h-4 w-4 text-blue-600 dark:text-blue-400" aria-hidden="true" />}
            />
            {differenceCents !== 0 && (
              <p className={cn(
                'mt-2 rounded-lg px-3 py-2 text-center text-xs font-medium',
                differenceCents > 0
                  ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950/30 dark:text-emerald-300'
                  : 'bg-amber-50 text-amber-700 dark:bg-amber-950/30 dark:text-amber-300'
              )}>
                {differenceCents > 0
                  ? t('realAboveTheoretical', { amount: format(differenceCents) })
                  : t('realBelowTheoretical', { amount: format(-differenceCents) })}
              </p>
            )}
          </>
        )}

        <p className={cn('pt-2 text-center text-xs', statusColor)}>{t(`status.${status}`)}</p>
      </CardContent>
    </Card>
  )
}
