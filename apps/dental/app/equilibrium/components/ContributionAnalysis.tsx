'use client'

import { useTranslations } from 'next-intl'
import { PieChart } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { HelpTip } from '@/components/dashboard/panel/HelpTip'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { withoutZeroCents } from '../scenario'

interface ContributionAnalysisProps {
  numbers: BreakEvenNumbers
  /** Split that is being tried out, instead of the one of the clinic. */
  variableCostPercentage?: number
  contributionMargin?: number
}

export function ContributionAnalysis({
  numbers,
  variableCostPercentage = numbers.variableCostPercentage,
  contributionMargin = numbers.contributionMargin,
}: ContributionAnalysisProps) {
  const t = useTranslations('equilibrium')
  const { format } = usePanelCurrency()

  const formatPercent = (value: number) => `${value.toFixed(1)}%`
  const formatShort = (cents: number) => withoutZeroCents(format(cents))
  // Out of a hundred, so the two amounts always add up to it
  const materialsCents = Math.min(100_00, Math.round(variableCostPercentage * 100))
  const leftCents = 100_00 - materialsCents
  const hundred = formatShort(100_00)
  // The note tells where the cost of the clinic comes from, not the one being tried out
  const isSimulated = variableCostPercentage !== numbers.variableCostPercentage

  const parts = [
    { key: 'cost', name: t('sections.materialsPart'), value: variableCostPercentage, cents: materialsCents, color: 'bg-rose-600', text: 'text-foreground' },
    {
      key: 'margin',
      name: t('sections.leftPart'),
      value: contributionMargin,
      cents: leftCents,
      color: 'bg-emerald-700',
      text: 'text-emerald-700 dark:text-emerald-400',
    },
  ]

  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2 space-y-0 p-4 pb-4 sm:p-6 sm:pb-4">
        <div className="shrink-0 rounded-lg bg-violet-100 p-1.5 text-violet-600 dark:bg-violet-900/30 dark:text-violet-400">
          <PieChart className="h-4 w-4" aria-hidden="true" />
        </div>
        <CardTitle className="text-base font-medium">{t('sections.costBreakdown', { hundred })}</CardTitle>
        <HelpTip label={t('sections.costBreakdown', { hundred })}>{t('sections.costBreakdownTooltip')}</HelpTip>
      </CardHeader>
      <CardContent className="space-y-6 p-4 pt-0 sm:p-6 sm:pt-0">
        <div className="space-y-3">
          <div className="flex h-8 overflow-hidden rounded-lg" aria-hidden="true">
            {parts.map((part) => (
              <div
                key={part.key}
                className={`flex items-center justify-center text-xs font-medium text-white transition-all ${part.color}`}
                style={{ width: `${Math.min(100, Math.max(0, part.value))}%` }}
              >
                {part.value > 15 && formatPercent(part.value)}
              </div>
            ))}
          </div>
          <dl className="flex flex-wrap justify-between gap-x-6 gap-y-2 text-sm">
            {parts.map((part) => (
              <div key={part.key} className="flex items-start gap-2">
                <dt className="flex items-baseline gap-2 text-muted-foreground">
                  <span className={`h-3 w-3 shrink-0 rounded ${part.color}`} aria-hidden="true" />
                  {part.name}
                </dt>
                <dd className={`shrink-0 font-medium tabular-nums ${part.text}`}>{formatShort(part.cents)}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="space-y-2 rounded-lg bg-muted/50 p-4">
          <p className="text-sm text-muted-foreground">
            {leftCents > 0
              ? t('sections.contributionPerHundred', {
                  hundred,
                  materials: formatShort(materialsCents),
                  left: formatShort(leftCents),
                })
              : t('sections.materialsTakeAll')}
          </p>
          {!isSimulated && (
            <p className="text-xs text-muted-foreground">
              {numbers.variableCostSource === 'calculated'
                ? t('sections.costBreakdownWindow', {
                    sample: numbers.variableCostSampleSize,
                    days: numbers.variableCostDays,
                  })
                : t('sections.materialsAssumed', { materials: formatShort(materialsCents), hundred })}
            </p>
          )}
        </div>
      </CardContent>
    </Card>
  )
}
