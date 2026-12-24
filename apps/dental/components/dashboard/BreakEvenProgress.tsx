'use client'

import { useId, useMemo, useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import {
  AlertCircle,
  Calendar,
  ChevronDown,
  ChevronUp,
  Flame,
  Lightbulb,
  Pencil,
  Target,
  TrendingUp,
  Trophy,
  type LucideIcon,
} from 'lucide-react'
import { Badge, badgeVariants } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { cn } from '@/lib/utils'
import { HelpTip } from './panel/HelpTip'
import { MonthlyGoalDialog } from './panel/MonthlyGoalDialog'
import { usePanelCurrency } from './panel/PanelCurrency'
import {
  goalPercentText,
  summarizeMonthlyGoal,
  type GoalStatus,
  type MonthlyGoalSummary,
} from './panel/monthly-goal'

interface BreakEvenProgressProps {
  clinicId: string
  /** Income that covers the costs of the month, without the suggested extra. */
  breakEvenCents: number
  /** Break-even point plus the safety margin the app suggests. */
  suggestedTargetCents: number
  /** Goal set by the clinic, if it has one. */
  monthlyGoalCents?: number | null
  currentRevenueCents: number
  actualDaysWorked: number
  totalWorkDaysInPeriod: number
  remainingWorkingDays: number
  /** Missing when the person may not change the goal. */
  onGoalSaved?: (goalCents: number | null) => void
}

const STATUS_STYLES: Record<GoalStatus, { icon: LucideIcon; text: string; surface: string; border: string; bar: string }> = {
  success: {
    icon: Trophy,
    text: 'text-emerald-700 dark:text-emerald-400',
    surface: 'bg-emerald-100 dark:bg-emerald-950/30',
    border: 'border-emerald-200 dark:border-emerald-900',
    bar: 'bg-emerald-600',
  },
  ontrack: {
    icon: Flame,
    text: 'text-blue-700 dark:text-blue-300',
    surface: 'bg-primary/10 dark:bg-primary/20',
    border: 'border-primary/30 dark:border-primary/40',
    bar: 'bg-primary',
  },
  warning: {
    icon: TrendingUp,
    text: 'text-amber-700 dark:text-amber-400',
    surface: 'bg-amber-100 dark:bg-amber-950/30',
    border: 'border-amber-200 dark:border-amber-900',
    bar: 'bg-amber-600',
  },
  danger: {
    icon: AlertCircle,
    text: 'text-red-700 dark:text-red-300',
    surface: 'bg-destructive/10 dark:bg-destructive/20',
    border: 'border-destructive/30 dark:border-destructive/40',
    bar: 'bg-destructive',
  },
  empty: {
    icon: Calendar,
    text: 'text-foreground',
    surface: 'bg-muted',
    border: 'border-border',
    bar: 'bg-muted-foreground',
  },
}

function GoalBar({ goal, className }: { goal: MonthlyGoalSummary; className?: string }) {
  const t = useTranslations('dashboardComponents.breakEvenProgress')
  const filled = Math.min(100, goal.percent)

  return (
    <div
      role="progressbar"
      aria-label={t('title')}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Number(goalPercentText(filled))}
      className={cn('relative w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className={cn('h-full rounded-full transition-all duration-500', STATUS_STYLES[goal.status].bar)}
        style={{ width: `${filled}%` }}
      />
      {goal.breakEvenMarkPercent !== null && goal.breakEvenGapCents > 0 && (
        <div
          className="absolute inset-y-0 w-0.5 bg-amber-500"
          style={{ left: `${goal.breakEvenMarkPercent}%` }}
          title={t('breakEvenMarker')}
        />
      )}
    </div>
  )
}

export function BreakEvenProgress({
  clinicId,
  breakEvenCents,
  suggestedTargetCents,
  monthlyGoalCents,
  currentRevenueCents,
  actualDaysWorked,
  totalWorkDaysInPeriod,
  remainingWorkingDays,
  onGoalSaved,
}: BreakEvenProgressProps) {
  const t = useTranslations('dashboardComponents.breakEvenProgress')
  const tEquilibrium = useTranslations('equilibrium.sections')
  const { format } = usePanelCurrency()
  const detailsId = useId()
  const [isExpanded, setIsExpanded] = useState(false)
  const [isEditingGoal, setIsEditingGoal] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)

  const goal = useMemo(() => summarizeMonthlyGoal({
    breakEvenCents,
    suggestedTargetCents,
    manualGoalCents: monthlyGoalCents,
    currentRevenueCents,
    workedDays: actualDaysWorked,
    totalWorkDays: totalWorkDaysInPeriod,
    remainingWorkDays: remainingWorkingDays,
  }), [
    breakEvenCents,
    suggestedTargetCents,
    monthlyGoalCents,
    currentRevenueCents,
    actualDaysWorked,
    totalWorkDaysInPeriod,
    remainingWorkingDays,
  ])

  const styles = STATUS_STYLES[goal.status]
  const StatusIcon = styles.icon
  // Nobody can go faster on days that are over
  const hasNoDaysLeft = remainingWorkingDays <= 0

  return (
    <Card className={cn('border-2 transition-all duration-200 hover:shadow-lg', styles.border)}>
      <div className="space-y-2 px-4 py-3">
        {/* On a narrow phone the title or the state takes a second line, see GOAL_HEIGHT */}
        <div className="flex min-h-16 flex-wrap items-center gap-2 min-[340px]:min-h-12 min-[375px]:min-h-0">
          {/* As wide as its longest word at least, so the state goes to its own line instead of covering it */}
          <div className="flex w-min grow items-center gap-2">
            <Target className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            <h3 className="font-semibold">{t('title')}</h3>
            <Badge variant="outline" className="hidden px-1.5 py-0 font-normal text-muted-foreground sm:flex">
              <Calendar className="mr-0.5 h-2.5 w-2.5" aria-hidden="true" />
              {t('currentMonthOnly')}
            </Badge>
          </div>
          <div className="ml-auto flex shrink-0 items-center gap-2">
            <HelpTip
              label={t(`status.${goal.status}`)}
              className={cn(badgeVariants({ variant: 'outline' }), 'whitespace-nowrap', styles.surface, styles.text, styles.border)}
              trigger={
                <>
                  <StatusIcon className="mr-1 h-3 w-3" aria-hidden="true" />
                  {t(`status.${goal.status}`)}
                </>
              }
            >
              <p>
                {goal.status !== 'success' && hasNoDaysLeft
                  ? t('suggestion.noDaysLeft', { gap: format(goal.goalGapCents) })
                  : t(`status_tooltip.${goal.status}`)}
              </p>
            </HelpTip>
            <Button
              variant="ghost"
              size="icon"
              className="relative h-8 w-8 after:absolute after:-inset-1.5"
              onClick={() => setIsExpanded((open) => !open)}
              aria-expanded={isExpanded}
              aria-controls={detailsId}
              aria-label={isExpanded ? t('collapse') : t('expand')}
            >
              {isExpanded
                ? <ChevronUp className="h-4 w-4" aria-hidden="true" />
                : <ChevronDown className="h-4 w-4" aria-hidden="true" />}
            </Button>
          </div>
        </div>

        {!isExpanded && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 sm:flex-nowrap">
            <span className="min-w-12 text-lg font-bold tabular-nums">{goalPercentText(goal.percent)}%</span>
            <GoalBar goal={goal} className="h-2 min-w-0 flex-1" />
            <span className="w-full text-xs tabular-nums text-muted-foreground sm:w-auto sm:whitespace-nowrap">
              {format(currentRevenueCents)} / {format(goal.targetCents)}
            </span>
          </div>
        )}
      </div>

      {isExpanded && (
        <CardContent id={detailsId} className="space-y-6 animate-in fade-in-0 slide-in-from-top-2 duration-200">
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">{t('progress')}</span>
              <span className="text-lg font-bold tabular-nums">{goalPercentText(goal.percent, 1)}%</span>
            </div>
            <GoalBar goal={goal} className="h-3" />
            <div className="flex flex-wrap items-center justify-between gap-x-4 text-xs tabular-nums text-muted-foreground">
              <span>{format(currentRevenueCents)}</span>
              <span>{format(goal.targetCents)}</span>
            </div>
          </div>

          {/* Two per line, or one when an amount needs the whole line */}
          <div className="flex flex-wrap gap-4 [&>*]:flex-[1_1_calc(50%-0.5rem)]">
            <GoalFact icon={TrendingUp} label={t('current')} value={format(currentRevenueCents)} />
            <GoalFact icon={Calendar} label={t('daysWorked')} value={`${actualDaysWorked} / ${totalWorkDaysInPeriod}`} />
            {goal.breakEvenMarkPercent !== null && goal.breakEvenGapCents > 0 && (
              <GoalFact
                icon={Target}
                label={t('toBreakEven')}
                value={format(goal.breakEvenGapCents)}
                className="text-amber-700 dark:text-amber-400"
              />
            )}
            <div className="space-y-1">
              <GoalFact icon={Target} label={t('toGoal')} value={format(goal.goalGapCents)} />
              <div className="flex items-center gap-2">
                <Badge variant="outline">
                  {goal.isManual ? t('editGoal.manualGoal') : t('editGoal.calculatedGoal')}
                </Badge>
                {onGoalSaved && (
                  <Button
                    ref={editButton}
                    variant="ghost"
                    size="icon"
                    className="relative h-8 w-8 after:absolute after:-inset-1.5"
                    onClick={() => setIsEditingGoal(true)}
                    aria-label={t('editGoal.edit')}
                  >
                    <Pencil className="h-4 w-4" aria-hidden="true" />
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Otherwise a saved goal would seem to have been ignored */}
          {!goal.isManual && Boolean(monthlyGoalCents) && (
            <p className="text-sm text-muted-foreground">
              {tEquilibrium('goalBelowBreakEven', { amount: format(monthlyGoalCents ?? 0) })}
            </p>
          )}

          <GoalMessage
            goal={goal}
            currentRevenueCents={currentRevenueCents}
            remainingWorkingDays={remainingWorkingDays}
            hasNoDaysLeft={hasNoDaysLeft}
          />
        </CardContent>
      )}

      {isEditingGoal && onGoalSaved && (
        <MonthlyGoalDialog
          clinicId={clinicId}
          breakEvenCents={breakEvenCents}
          onClose={() => setIsEditingGoal(false)}
          onSaved={onGoalSaved}
          openedBy={editButton}
        />
      )}
    </Card>
  )
}

function GoalFact({ icon: Icon, label, value, className }: {
  icon: LucideIcon
  label: string
  value: string
  className?: string
}) {
  return (
    <div className={cn('space-y-1 text-foreground', className)}>
      <p className={cn('flex items-center gap-1.5 text-xs', className ?? 'text-muted-foreground')}>
        <Icon className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        {label}
      </p>
      <p className="whitespace-nowrap text-lg font-bold tabular-nums sm:text-xl">{value}</p>
    </div>
  )
}

function GoalMessage({ goal, currentRevenueCents, remainingWorkingDays, hasNoDaysLeft }: {
  goal: MonthlyGoalSummary
  currentRevenueCents: number
  remainingWorkingDays: number
  hasNoDaysLeft: boolean
}) {
  const t = useTranslations('dashboardComponents.breakEvenProgress')
  const { format } = usePanelCurrency()
  const styles = STATUS_STYLES[goal.status]

  if (goal.status === 'success') {
    const excessCents = currentRevenueCents - goal.targetCents
    return (
      <GoalNote icon={Trophy} styles={styles} title={t('congratulations')}>
        {t('goalReached', { excess: format(excessCents), isExact: String(excessCents === 0) })}
      </GoalNote>
    )
  }

  if (hasNoDaysLeft) {
    return (
      <GoalNote
        icon={Calendar}
        styles={styles}
        title={t('suggestion.noDaysLeft', { gap: format(goal.goalGapCents) })}
      />
    )
  }

  const isLate = goal.daysAtCurrentPace !== null && goal.daysAtCurrentPace > remainingWorkingDays

  return (
    <>
      {goal.daysAtCurrentPace === null ? (
        <GoalNote icon={AlertCircle} styles={styles} title={t('noRevenueYet')}>
          {t('noRevenueHelp', { remaining: remainingWorkingDays })}
        </GoalNote>
      ) : (
        <GoalNote
          icon={TrendingUp}
          styles={styles}
          title={t(isLate ? 'projectionLate' : 'projection', {
            days: goal.daysAtCurrentPace,
            remaining: remainingWorkingDays,
          })}
        >
          {isLate ? t('atRisk') : null}
        </GoalNote>
      )}
      <div className="flex items-start gap-2 border-t pt-4 text-sm">
        <Lightbulb className="mt-0.5 h-4 w-4 shrink-0 text-amber-600 dark:text-amber-500" aria-hidden="true" />
        <div>
          <p className="mb-1 font-medium">{t('suggestion.title')}</p>
          <p className="text-muted-foreground">
            {t('suggestion.message', { daily: format(goal.dailyNeededCents), remainingDays: remainingWorkingDays })}
          </p>
        </div>
      </div>
    </>
  )
}

function GoalNote({ icon: Icon, styles, title, children }: {
  icon: LucideIcon
  styles: (typeof STATUS_STYLES)[GoalStatus]
  title: string
  children?: React.ReactNode
}) {
  return (
    <div className={cn('flex items-start gap-2 rounded-lg p-4', styles.surface)}>
      <Icon className={cn('mt-0.5 h-4 w-4 shrink-0', styles.text)} aria-hidden="true" />
      <div className="space-y-1">
        <p className={cn('text-sm font-medium', styles.text)}>{title}</p>
        {children && <p className="text-xs text-muted-foreground">{children}</p>}
      </div>
    </div>
  )
}
