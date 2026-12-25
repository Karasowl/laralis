import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Progress } from '@/components/ui/progress'
import type { RequirementId } from '../steps'

interface SetupProgressProps {
  steps: Array<{ id: RequirementId; title: string; caption: string }>
  /** None once everything is ready */
  activeStepId: RequirementId | null
  isStepDone: (id: RequirementId) => boolean
  /** The steps after the first pending one stay closed */
  maxAccessibleIndex: number
  /** False while the state of some step could not be read */
  known: boolean
  checking: boolean
  loading: boolean
  onRefresh: () => Promise<unknown>
  onOpen: (id: RequirementId) => void
}

/** How far the clinic is, and the way to each step */
export function SetupProgress({
  steps,
  activeStepId,
  isStepDone,
  maxAccessibleIndex,
  known,
  checking,
  loading,
  onRefresh,
  onOpen,
}: SetupProgressProps) {
  const t = useTranslations('setupWizard')
  const completedSteps = steps.filter((step) => isStepDone(step.id)).length
  const progressValue = steps.length ? Math.round((completedSteps / steps.length) * 100) : 0
  const allDone = completedSteps === steps.length

  return (
    <Card className="space-y-6 p-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div className="space-y-2">
          {known && (
            <Badge variant={allDone ? 'default' : 'secondary'} className="w-fit">
              {allDone ? t('progress.badge.complete') : t('progress.badge.incomplete')}
            </Badge>
          )}
          <h2 className="text-2xl font-semibold">
            {known
              ? t('progress.count', { completed: completedSteps, total: steps.length })
              : t(checking || loading ? 'progress.refreshing' : 'toasts.checkError')}
          </h2>
          <p className="text-sm text-muted-foreground">{t('progress.description')}</p>
        </div>
        <div className="md:w-64">
          {known && <Progress value={progressValue} className="h-2" />}
          {known && (
            <div className="mt-2 flex items-center justify-between text-xs text-muted-foreground">
              <span>{t('progress.label')}</span>
              <span>{t('progress.percent', { value: progressValue })}</span>
            </div>
          )}
          <div className="mt-3 flex items-center justify-end">
            <Button
              variant="outline"
              size="sm"
              onClick={() => void onRefresh()}
              disabled={checking}
            >
              {checking ? t('progress.refreshing') : t('progress.refresh')}
            </Button>
          </div>
        </div>
      </div>
      <div className="border-t pt-4">
        <div className="flex flex-col gap-2 md:flex-row md:gap-3 md:overflow-x-auto md:pb-1">
          {steps.map((step, index) => {
            const done = isStepDone(step.id)
            const isActive = step.id === activeStepId
            const locked = index > maxAccessibleIndex
            return (
              <button
                key={step.id}
                type="button"
                onClick={() => {
                  if (locked) {
                    toast.info(t('navigation.locked'))
                    return
                  }
                  onOpen(step.id)
                }}
                disabled={locked}
                aria-current={isActive ? 'step' : undefined}
                className={`rounded-xl border px-4 py-2 text-left transition md:min-w-[170px] md:py-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${
                  locked
                    ? 'cursor-not-allowed opacity-50'
                    : isActive
                      ? 'border-primary bg-primary/10 shadow-sm'
                      : done
                        ? 'border-emerald-200 bg-emerald-50 dark:border-emerald-900 dark:bg-emerald-950/40'
                        : 'border-border/60 bg-muted/20 hover:border-border hover:bg-muted/40'
                }`}
              >
                <span className="text-xs font-semibold uppercase text-muted-foreground">
                  {t('stepper.step', { index: index + 1 })}
                </span>
                <p className="text-sm font-semibold leading-tight">{step.title}</p>
                <p className="hidden text-xs text-muted-foreground md:block">{step.caption}</p>
              </button>
            )
          })}
        </div>
      </div>
    </Card>
  )
}
