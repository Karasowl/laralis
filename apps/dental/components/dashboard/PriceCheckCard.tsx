'use client'

import { useTranslations } from 'next-intl'
import { Calculator } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { ProfitAnalysisData } from '@/hooks/use-profit-analysis'
import { cn } from '@/lib/utils'
import { HelpTip } from './panel/HelpTip'
import { usePanelCurrency } from './panel/PanelCurrency'
import { NOTE_TONES } from './panel/tones'

interface PriceCheckCardProps {
  data: ProfitAnalysisData
  /** Its costs are the ones of all its days, not only of those until today. */
  isFinished?: boolean
}

/** Whether what was done is enough for the costs of the settings. It is a calculation, not money that came in. */
export function PriceCheckCard({ data, isFinished = false }: PriceCheckCardProps) {
  const t = useTranslations('dashboardComponents.priceCheck')
  const { format } = usePanelCurrency()

  const { costs, billed_revenue_cents: billed } = data
  const left = data.profits.theoretical_profit_cents
  const rows = [
    { key: 'materials', cents: costs.variable_cents, note: t('materialsNote') },
    { key: 'fixed', cents: costs.configured_fixed_cents, note: t(isFinished ? 'fixedWholePeriod' : 'fixedUntilToday') },
    { key: 'equipment', cents: costs.depreciation_cents, note: t(isFinished ? 'equipmentWholePeriod' : 'equipmentUntilToday') },
  ].filter((row) => row.cents > 0)

  return (
    <Card>
      <CardHeader className="p-4 pb-3 sm:p-6 sm:pb-3">
        <CardTitle className="flex items-center gap-2 text-base sm:text-lg">
          <Calculator className="h-5 w-5 shrink-0 text-primary" aria-hidden="true" />
          {t('title')}
          <HelpTip label={t('title')}>{t('help')}</HelpTip>
        </CardTitle>
        <CardDescription className="text-xs sm:text-sm">{t('description')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 p-4 pt-0 sm:p-6 sm:pt-0">
        {billed === 0 ? (
          <p className="text-sm text-muted-foreground">{t('nothingBilled')}</p>
        ) : (
          <>
            <dl className="divide-y text-sm">
              <div className="flex flex-wrap justify-between gap-x-4 py-2.5">
                <dt>{t('billed')}</dt>
                <dd className="ml-auto tabular-nums">{format(billed)}</dd>
              </div>
              {rows.map((row) => (
                <div key={row.key} className="flex flex-wrap justify-between gap-x-4 py-2.5">
                  <dt className="min-w-0 flex-1 basis-36">
                    {t(row.key)}
                    <span className="block text-xs text-muted-foreground">{row.note}</span>
                  </dt>
                  <dd className="ml-auto tabular-nums">{format(-row.cents)}</dd>
                </div>
              ))}
            </dl>
            {rows.length === 0
              ? <p className="text-sm text-muted-foreground">{t('noCosts')}</p>
              : (
                <p className={cn('rounded-lg border px-4 py-3 font-medium', NOTE_TONES[left < 0 ? 'warning' : 'good'])}>
                  {left < 0 ? t('short', { amount: format(-left) }) : t('enough', { amount: format(left) })}
                </p>
              )}
          </>
        )}
      </CardContent>
    </Card>
  )
}
