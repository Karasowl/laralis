'use client'

import Link from 'next/link'
import type { GoalSaved } from '@/lib/calc/profit-goal'
import { useTranslations } from 'next-intl'
import { Target } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { BreakEvenProgress } from '../BreakEvenProgress'
import type { BreakEvenNumbers } from './break-even'
import { TOUCH_BUTTON } from './touch'

interface GoalSectionProps {
  clinicId: string
  numbers: BreakEvenNumbers
  goalCents: number | null
  /** Missing when the person may not change the goal. */
  onGoalSaved?: GoalSaved
  currentRevenueCents: number
}

/** Goal of the month, or what is missing to have one. */
export function GoalSection({ clinicId, numbers, goalCents, onGoalSaved, currentRevenueCents }: GoalSectionProps) {
  const t = useTranslations('dashboardComponents.breakEvenProgress')
  const tEquilibrium = useTranslations('equilibrium.sections')
  const isUnreachable = numbers.status === 'unreachable'

  if (numbers.status === 'ready' || (goalCents && !isUnreachable)) {
    return (
      <BreakEvenProgress
        numbers={numbers}
        clinicId={clinicId}
        breakEvenCents={numbers.breakEvenCents}
        suggestedTargetCents={numbers.suggestedTargetCents}
        monthlyGoalCents={numbers.profitPlan?.revenueCents ?? goalCents}
        currentRevenueCents={currentRevenueCents}
        actualDaysWorked={numbers.workedDays}
        totalWorkDaysInPeriod={numbers.workedDays + numbers.remainingWorkDays}
        remainingWorkingDays={numbers.remainingWorkDays}
        onGoalSaved={onGoalSaved}
      />
    )
  }

  return (
    <Card className="flex flex-wrap items-center gap-x-4 gap-y-3 border-2 px-4 py-3 sm:min-h-24">
      <Target className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
      <div className="min-w-0 flex-1 basis-48">
        <h3 className="font-semibold">{t('title')}</h3>
        <p className="text-sm text-muted-foreground">
          {isUnreachable ? tEquilibrium('materialsTakeAll') : t('needsFixedCosts')}
        </p>
      </div>
      <Button asChild variant="outline" size="sm" className={TOUCH_BUTTON}>
        {isUnreachable
          ? <Link href="/services">{tEquilibrium('reviewServices')}</Link>
          : <Link href="/fixed-costs">{t('addFixedCosts')}</Link>}
      </Button>
    </Card>
  )
}
