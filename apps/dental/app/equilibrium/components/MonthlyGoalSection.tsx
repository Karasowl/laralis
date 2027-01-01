'use client'

import type { GoalSaved } from '@/lib/calc/profit-goal'
import { useTranslations } from 'next-intl'
import { TrendingUp, Calculator, Shield } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { NoteLink } from '@/components/ui/note-link'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import { FitAmount } from '@/components/dashboard/panel/FitAmount'
import { GoalOwner } from '@/components/dashboard/panel/GoalOwner'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { cn } from '@/lib/utils'
import type { Scenario, evaluateScenario } from '../scenario'
import { SectionTitle } from './SectionTitle'

interface MonthlyGoalSectionProps {
  clinicId: string
  numbers: BreakEvenNumbers
  scenario: Scenario
  result: ReturnType<typeof evaluateScenario>
  /** Goal that the clinic saved, if it has one. */
  goalCents: number | null
  /** Missing when the person may not change the goal. */
  onGoalSaved?: GoalSaved
  /** The numbers come from the simulator, so the goal on screen is nobody's. */
  isSimulated: boolean
}

export function MonthlyGoalSection({
  clinicId,
  numbers,
  scenario,
  result,
  goalCents,
  onGoalSaved,
  isSimulated,
}: MonthlyGoalSectionProps) {
  const t = useTranslations('equilibrium')
  const tCommon = useTranslations('common')
  const { format } = usePanelCurrency()
  const daily = isSimulated ? result.dailyTargetCents : numbers.profitPlan?.dailyCents ?? result.dailyTargetCents
  const hasTarget = result.status !== 'noCosts' && result.status !== 'unreachable'
  const amount = (cents: number) => (hasTarget ? format(cents) : tCommon('notAvailable'))
  const { targetSource } = result
  const isGoal = targetSource === 'goal' || targetSource === 'margin'
  // Without a goal, or with one that asks for nothing else, there is no extra to show
  const hasExtra = hasTarget && result.safetyMarginCents > 0

  return (
    <section className="space-y-4">
      <SectionTitle title={t('sections.monthlyGoal')} help={t('sections.monthlyGoalTooltip')} />

      {isSimulated
        ? <p className="text-sm text-muted-foreground">{t('simulation.onlyATry')}</p>
        : hasTarget && (
          <GoalOwner
            numbers={numbers}
            clinicId={clinicId}
            breakEvenCents={result.breakEvenRevenueCents}
            goalCents={goalCents}
            onGoalSaved={onGoalSaved}
          />
        )}

      <div className={cn('grid gap-4 sm:grid-cols-2', hasExtra && 'xl:grid-cols-3')}>
        <Card className="border-emerald-200 bg-emerald-50/50 dark:border-emerald-900/50 dark:bg-emerald-950/20">
          <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
            <CardTitle className="text-sm font-medium">{t(isGoal ? 'monthly_target' : 'sections.neededMonthly')}</CardTitle>
            <div className="shrink-0 rounded-lg bg-emerald-100 p-2 text-emerald-600 dark:bg-emerald-900/30 dark:text-emerald-400">
              <TrendingUp className="h-4 w-4" aria-hidden="true" />
            </div>
          </CardHeader>
          <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
            <p className="break-words text-2xl font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
              <FitAmount amount={amount(result.monthlyTargetCents)} />
            </p>
            {hasTarget && targetSource === 'margin' && (
              <p className="mt-1 text-xs text-muted-foreground">{t('with_safety_margin')}</p>
            )}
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
              <FitAmount amount={amount(daily)} />
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              {t(isGoal ? 'sections.goalPerDay' : 'sections.neededPerDay', { days: scenario.workDays })}
            </p>
          </CardContent>
        </Card>

        {hasExtra && (
          <Card className="sm:col-span-2 xl:col-span-1">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 p-4 pb-2 sm:p-6 sm:pb-2">
              <CardTitle className="text-sm font-medium">{t(targetSource === 'goal' ? 'sections.goalExtra' : 'safety_margin')}</CardTitle>
              <div className="shrink-0 rounded-lg bg-slate-100 p-2 text-slate-600 dark:bg-slate-800 dark:text-slate-400">
                <Shield className="h-4 w-4" aria-hidden="true" />
              </div>
            </CardHeader>
            <CardContent className="p-4 pt-0 sm:p-6 sm:pt-0">
              <p className="break-words text-2xl font-bold tabular-nums">
                <FitAmount amount={format(result.safetyMarginCents)} />
              </p>
              <p className="mt-1 text-xs text-muted-foreground">{t('sections.extraNote')}</p>
            </CardContent>
          </Card>
        )}
      </div>

      {scenario.workDays === numbers.workDays && <WorkDaysNote numbers={numbers} />}
    </section>
  )
}

/** Where the working days of the month come from. */
function WorkDaysNote({ numbers }: { numbers: BreakEvenNumbers }) {
  const t = useTranslations('equilibrium.sections.workDays')
  const { workDays: days, workDaysSource: source = 'monthly' } = numbers

  return (
    <p className="text-sm text-muted-foreground">
      {t(source, { days })}
      {source === 'assumed' && <> <NoteLink href="/time">{t('setYours')}</NoteLink></>}
    </p>
  )
}
