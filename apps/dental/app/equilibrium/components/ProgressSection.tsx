'use client'

import { useTranslations } from 'next-intl'
import { AlertTriangle, CheckCircle, TrendingUp } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import { FitAmount } from '@/components/dashboard/panel/FitAmount'
import { goalPercentText } from '@/components/dashboard/panel/monthly-goal'
import { usePanelCurrency } from '@/components/dashboard/panel/PanelCurrency'
import { BADGE_TONES, NOTE_TONES, TEXT_TONES } from '@/components/dashboard/panel/tones'
import { cn } from '@/lib/utils'
import type { evaluateScenario } from '../scenario'
import { ScenarioNote } from './ScenarioNote'
import { SectionTitle } from './SectionTitle'

interface ProgressSectionProps {
  currentRevenueCents: number
  result: ReturnType<typeof evaluateScenario>
}

export function ProgressSection({ currentRevenueCents, result }: ProgressSectionProps) {
  const t = useTranslations('equilibrium')
  const tGoal = useTranslations('dashboardComponents.breakEvenProgress')
  const { format } = usePanelCurrency()
  const { status, daysToTarget: days, remainingWorkingDays: remaining } = result
  const title = <SectionTitle title={t('sections.currentProgress')} help={t('sections.currentProgressTooltip')} />

  if (status === 'noCosts' || status === 'unreachable') {
    return (
      <section className="space-y-4">
        {title}
        <Card>
          <CardContent className="space-y-2 p-4 text-sm sm:p-6">
            <p>
              <span className="text-muted-foreground">{t('current_revenue')}: </span>
              <span className="font-medium tabular-nums">{format(currentRevenueCents)}</span>
            </p>
            <ScenarioNote status={status} className="text-muted-foreground" />
          </CardContent>
        </Card>
      </section>
    )
  }

  const isGoalReached = status === 'reached'
  const isAtRisk = !isGoalReached && days !== null && days > remaining
  const badge = isGoalReached
    ? { tone: BADGE_TONES.good, text: t('summary.goalBadge') }
    : days === null
      ? { tone: BADGE_TONES.neutral, text: t('summary.noIncomeBadge') }
      : isAtRisk
        ? { tone: BADGE_TONES.bad, text: t('summary.gapBadgeAtRisk', { days, remaining }) }
        : { tone: BADGE_TONES.neutral, text: t('summary.gapBadge', { days }) }

  return (
    <section className="space-y-4">
      {title}

      <Card>
        <CardHeader className="p-4 pb-4 sm:p-6 sm:pb-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <CardTitle className="flex items-center gap-2 text-base font-medium">
                <TrendingUp className="h-4 w-4 shrink-0" aria-hidden="true" />
                {t('monthly_progress')}
              </CardTitle>
              <div className="mt-1 flex flex-wrap items-center gap-2">
                <CardDescription>{t('current_vs_target')}</CardDescription>
                <Badge variant="outline" className={cn('whitespace-normal text-xs', badge.tone)}>{badge.text}</Badge>
              </div>
            </div>
            <div className="shrink-0 text-right">
              <p className="text-2xl font-bold tabular-nums">{goalPercentText(result.progressPercentage, 1)}%</p>
              <p className="text-xs text-muted-foreground">{t('completed')}</p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-6 p-4 pt-0 sm:p-6 sm:pt-0">
          <div className="space-y-2">
            <Progress value={Math.min(100, result.progressPercentage)} className="h-4" aria-hidden="true" />
            <dl className="flex flex-wrap justify-between gap-x-4 gap-y-1 text-sm">
              <div className="flex gap-1">
                <dt className="text-muted-foreground">{t('current_revenue')}:</dt>
                <dd className="font-medium tabular-nums">{format(currentRevenueCents)}</dd>
              </div>
              <div className="flex gap-1">
                <dt className="text-muted-foreground">{t('target')}:</dt>
                <dd className="font-medium tabular-nums">{format(result.monthlyTargetCents)}</dd>
              </div>
            </dl>
          </div>

          {isGoalReached ? (
            <div className={cn('flex items-center gap-3 rounded-lg border p-4', NOTE_TONES.good)}>
              <CheckCircle className="h-5 w-5 shrink-0" aria-hidden="true" />
              <p className="text-sm">{t('summary.goalMessage')}</p>
            </div>
          ) : (
            <div className="space-y-3 rounded-lg bg-muted/50 p-4">
              <p className="flex items-center gap-2 text-sm font-medium">
                <AlertTriangle className={cn('h-4 w-4 shrink-0', TEXT_TONES.warning)} aria-hidden="true" />
                {t('revenue_gap')}
              </p>
              {remaining <= 0 ? (
                // Nobody can go faster on days that are over
                <p className="text-sm text-muted-foreground">
                  {tGoal('suggestion.noDaysLeft', { gap: format(result.revenueGapCents) })}
                </p>
              ) : (
                <>
                  <dl className="grid grid-cols-2 gap-4">
                    <div className="flex min-w-0 flex-col justify-between">
                      <dt className="text-xs text-muted-foreground">{t('amount_needed')}</dt>
                      <dd className="break-words text-lg font-semibold tabular-nums">
                        <FitAmount amount={format(result.revenueGapCents)} />
                      </dd>
                    </div>
                    <div className="flex min-w-0 flex-col justify-between">
                      <dt className="text-xs text-muted-foreground">
                        {days === null ? t('summary.neededPerDay') : t('days_to_achieve')}
                      </dt>
                      <dd className="break-words text-lg font-semibold tabular-nums">
                        {days === null
                          ? <FitAmount amount={format(result.dailyNeededCents)} />
                          : t('summary.daysLabel', { days })}
                      </dd>
                    </div>
                  </dl>
                  {days === null && (
                    <p className="text-sm text-muted-foreground">{t('summary.noIncomeHelp', { remaining })}</p>
                  )}
                  {isAtRisk && (
                    <p className={cn('rounded-lg border p-3 text-sm', NOTE_TONES.bad)}>
                      {t('summary.atRiskWarning', { days, remaining })}
                    </p>
                  )}
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </section>
  )
}
