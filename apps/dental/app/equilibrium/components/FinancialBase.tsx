'use client'

import { useTranslations } from 'next-intl'
import { DollarSign, Target } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FitAmount } from '@/components/dashboard/panel/FitAmount'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import type { ScenarioStatus } from '../scenario'
import { ScenarioNote } from './ScenarioNote'
import { SectionTitle } from './SectionTitle'

interface FinancialBaseProps {
  fixedCostsCents: number
  breakEvenRevenueCents: number
  status: ScenarioStatus
}

export function FinancialBase({ fixedCostsCents, breakEvenRevenueCents, status }: FinancialBaseProps) {
  const t = useTranslations('equilibrium')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()
  // A clinic can have a goal and still miss its costs, so the status alone does not tell
  const missing = status === 'unreachable' ? status : fixedCostsCents <= 0 ? 'noCosts' : null

  return (
    <section className="space-y-4">
      <SectionTitle title={t('sections.financialBase')} help={t('sections.financialBaseTooltip')} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t('fixed_costs')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-primary/10 p-2 text-primary">
              <DollarSign className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums"><FitAmount amount={format(fixedCostsCents)} /></p>
            <p className="mt-1 text-xs text-muted-foreground">{t('sections.monthlyFixedWithDepreciation')}</p>
          </CardContent>
        </Card>

        <Card className="border-amber-200 bg-amber-50/50 dark:border-amber-900/50 dark:bg-amber-950/20">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t('break_even')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-amber-100 p-2 text-amber-600 dark:bg-amber-900/30 dark:text-amber-400">
              <Target className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums text-amber-700 dark:text-amber-400">
              <FitAmount amount={missing ? tCommon('notAvailable') : format(breakEvenRevenueCents)} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">{t('minimum_revenue')}</p>
          </CardContent>
        </Card>
      </div>

      {missing ? <ScenarioNote status={missing} className="text-sm text-muted-foreground" /> : (
        <p className="text-sm text-muted-foreground">
          {t('sections.financialBaseDescription', { breakEven: format(breakEvenRevenueCents) })}
        </p>
      )}
    </section>
  )
}
