'use client'

import { useTranslations } from 'next-intl'
import { TrendingUp, Calculator, Shield } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { FitAmount } from '@/components/dashboard/panel/FitAmount'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import type { Scenario, evaluateScenario } from '../scenario'
import { SectionTitle } from './SectionTitle'

interface MonthlyGoalSectionProps {
  scenario: Scenario
  result: ReturnType<typeof evaluateScenario>
}

export function MonthlyGoalSection({ scenario, result }: MonthlyGoalSectionProps) {
  const t = useTranslations('equilibrium')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()
  const hasTarget = result.status !== 'noCosts' && result.status !== 'unreachable'
  const amount = (cents: number) => (hasTarget ? format(cents) : tCommon('notAvailable'))

  const targetNote = {
    margin: t('with_safety_margin'),
    goal: t('sections.goalFromClinic'),
    goalBelowBreakEven: t('sections.goalFromBreakEven'),
  }[result.targetSource]
  const marginNote = {
    margin: t('simulation.safety_margin_hint'),
    goal: t('sections.goalAboveBreakEven'),
    goalBelowBreakEven: t('sections.goalBelowBreakEven', { amount: format(scenario.manualTargetCents) }),
  }[result.targetSource]

  return (
    <section className="space-y-4">
      <SectionTitle title={t('sections.monthlyGoal')} help={t('sections.monthlyGoalTooltip')} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t('monthly_target')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              <FitAmount amount={amount(result.monthlyTargetCents)} />
            </p>
            {hasTarget && <p className="mt-1 text-xs text-muted-foreground">{targetNote}</p>}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t('daily_target')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-blue-100 p-2 text-blue-600 dark:bg-blue-900/30 dark:text-blue-400">
              <Calculator className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums">
              <FitAmount amount={amount(result.dailyTargetCents)} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('sections.workDaysOfMonth', { days: scenario.workDays })}
            </p>
          </CardContent>
        </Card>

        <Card className="sm:col-span-2 xl:col-span-1">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t('safety_margin')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-slate-100 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
              <Shield className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums">
              <FitAmount amount={amount(result.safetyMarginCents)}>
                {hasTarget && (
                  <span className="ml-2 whitespace-nowrap text-sm font-normal text-muted-foreground">
                    ({result.safetyMarginPercentage.toFixed(1)}%)
                  </span>
                )}
              </FitAmount>
            </p>
            {hasTarget && <p className="mt-1 text-xs text-muted-foreground">{marginNote}</p>}
          </CardContent>
        </Card>
      </div>
    </section>
  )
}
