'use client'

import { useRef, useState } from 'react'
import type { BreakEvenNumbers } from '@/components/dashboard/panel/break-even'
import type { GoalSaved } from '@/lib/calc/profit-goal'
import { useTranslations } from 'next-intl'
import { Pencil, Target } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { MonthlyGoalDialog } from './MonthlyGoalDialog'
import { usePanelCurrency } from './PanelCurrency'
import { TOUCH_BUTTON } from './touch'

interface GoalOwnerProps {
  clinicId: string
  numbers?: BreakEvenNumbers
  breakEvenCents: number
  /** Goal that the clinic saved, if it has one. */
  goalCents?: number | null
  /** Missing when the person may not change the goal. */
  onGoalSaved?: GoalSaved
  className?: string
}

/** Who chose the number that the month is measured against, and the way to change it. */
export function GoalOwner({ clinicId, numbers, breakEvenCents, goalCents, onGoalSaved, className }: GoalOwnerProps) {
  const t = useTranslations('dashboardComponents.breakEvenProgress.owner')
  const { format } = usePanelCurrency()
  const [isEditing, setIsEditing] = useState(false)
  const editButton = useRef<HTMLButtonElement>(null)

  const hasGoal = Boolean(goalCents && goalCents > 0)
  const canEdit = Boolean(onGoalSaved)
  const plan = numbers?.profitPlan
  const text = !hasGoal
    ? t(canEdit ? 'none' : 'noneReadOnly')
    : (goalCents ?? 0) < breakEvenCents
      // Otherwise a saved goal would seem to have been ignored
      ? t('belowCosts', { amount: format(goalCents ?? 0) })
      : t(canEdit ? 'own' : 'ownReadOnly')

  return (
    <div className={cn('flex flex-wrap items-center gap-x-3 gap-y-2', className)}>
      <p className="min-w-0 text-sm text-muted-foreground">
        {plan ? t('profit', { profit: format(plan.profitCents), revenue: format(plan.revenueCents) }) : text}
      </p>
      {onGoalSaved && (
        <Button
          ref={editButton}
          variant="outline"
          size="sm"
          className={cn(TOUCH_BUTTON, 'shrink-0')}
          onClick={() => setIsEditing(true)}
        >
          {hasGoal
            ? <Pencil className="mr-2 h-4 w-4" aria-hidden="true" />
            : <Target className="mr-2 h-4 w-4" aria-hidden="true" />}
          {t(hasGoal ? 'change' : 'set')}
        </Button>
      )}

      {isEditing && onGoalSaved && (
        <MonthlyGoalDialog
          key={clinicId}
          basis={numbers}
          clinicId={clinicId}
          breakEvenCents={breakEvenCents}
          onClose={() => setIsEditing(false)}
          onSaved={onGoalSaved}
          openedBy={editButton}
        />
      )}
    </div>
  )
}
