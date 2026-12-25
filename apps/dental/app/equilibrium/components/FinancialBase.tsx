'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, DollarSign, Target } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { NoteLink } from '@/components/ui/note-link'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { FitAmount } from '@/components/dashboard/panel/FitAmount'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { withoutZeroCents, type ScenarioStatus } from '../scenario'
import { ScenarioNote } from './ScenarioNote'
import { SectionTitle } from './SectionTitle'

interface FinancialBaseProps {
  numbers: BreakEvenNumbers
  breakEvenRevenueCents: number
  /** Share of the income that goes in materials, the one being tried out or the one of the clinic. */
  variableCostPercentage: number
  status: ScenarioStatus
  canSeeServices: boolean
}

export function FinancialBase({
  numbers,
  breakEvenRevenueCents,
  variableCostPercentage,
  status,
  canSeeServices,
}: FinancialBaseProps) {
  const t = useTranslations('equilibrium')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()
  const { fixedCostsCents } = numbers
  // A clinic can have a goal and still miss its costs, so the status alone does not tell
  const missing = status === 'unreachable' ? status : fixedCostsCents <= 0 ? 'noCosts' : null
  // The share of the materials moves with the last treatments, not with the ones of this month
  const isMeasured = numbers.variableCostSource === 'calculated'
    && variableCostPercentage === numbers.variableCostPercentage

  return (
    <section className="space-y-4">
      <SectionTitle title={t('sections.financialBase')} help={t('sections.financialBaseTooltip')} />

      <div className="grid gap-4 sm:grid-cols-2">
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
            {!missing && (
              <>
                <p className="mt-1 text-xs text-muted-foreground">{t('minimum_revenue')}</p>
                <MaterialsNotice
                  numbers={numbers}
                  variableCostPercentage={variableCostPercentage}
                  canSeeServices={canSeeServices}
                />
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t('fixed_costs')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-primary/10 p-2 text-primary">
              <DollarSign className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums"><FitAmount amount={format(fixedCostsCents)} /></p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t('sections.fixedCostsNote')}{' '}
              <NoteLink href="/fixed-costs">{t('sections.seeFixedCosts')}</NoteLink>
            </p>
          </CardContent>
        </Card>
      </div>

      {missing
        ? <ScenarioNote status={missing} canSeeServices={canSeeServices} className="text-sm text-muted-foreground" />
        : (
          <p className="text-sm text-muted-foreground">
            {t('sections.financialBaseDescription', {
              breakEven: format(breakEvenRevenueCents),
              fixed: format(fixedCostsCents),
              materials: format(breakEvenRevenueCents - fixedCostsCents),
              measured: isMeasured ? 'yes' : 'no',
              days: numbers.variableCostDays,
            })}
          </p>
        )}
    </section>
  )
}

/** Why the amount can be wrong: nobody loaded the materials, or there is no treatment to measure them. */
function MaterialsNotice({ numbers, variableCostPercentage, canSeeServices }: {
  numbers: BreakEvenNumbers
  variableCostPercentage: number
  canSeeServices: boolean
}) {
  const t = useTranslations('equilibrium.sections')
  const { format } = usePanelCurrency()
  // Another share is being tried out, so the one of the clinic does not count
  if (variableCostPercentage !== numbers.variableCostPercentage) return null

  const isAssumed = numbers.variableCostSource === 'fallback'
  if (!isAssumed && variableCostPercentage > 0) return null

  return (
    <div className="mt-3 flex items-start gap-2 border-t border-amber-200 pt-3 text-sm text-amber-900 dark:border-amber-900/50 dark:text-amber-100">
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
      {isAssumed ? (
        <p>
          {t('materialsAssumed', {
            materials: withoutZeroCents(format(Math.round(variableCostPercentage * 100))),
            hundred: withoutZeroCents(format(100_00)),
          })}
        </p>
      ) : (
        <p>
          {t('materialsMissing', { count: numbers.variableCostSampleSize })}
          {canSeeServices && (
            <> <NoteLink href="/services" className="text-current">{t('addMaterials')}</NoteLink></>
          )}
        </p>
      )}
    </div>
  )
}
