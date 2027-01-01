'use client'

import { useEffect, useState, type FormEvent, type RefObject } from 'react'
import { useTranslations } from 'next-intl'
import { AlertTriangle, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useTimeSettings } from '@/hooks/use-time-settings'
import { profitPlan, type GoalSaved, type ProfitBasis } from '@/lib/calc/profit-goal'
import { cn } from '@/lib/utils'
import { parseGoalCents } from './goal-amount'
import { usePanelCurrency } from './PanelCurrency'
import { TEXT_TONES } from './tones'
import { useInitialLoading } from './use-initial-loading'

type Mode = 'revenue' | 'profit'

interface MonthlyGoalDialogProps {
  basis?: ProfitBasis
  clinicId: string
  breakEvenCents: number
  onClose: () => void
  onSaved: GoalSaved
  openedBy: RefObject<HTMLButtonElement>
}

// Read the current choice before saving. Send only the changed goal, never the schedule.
export function MonthlyGoalDialog({ clinicId, basis, breakEvenCents, onClose, onSaved, openedBy }: MonthlyGoalDialogProps) {
  const t = useTranslations('dashboardComponents.breakEvenProgress.editGoal')
  const { format } = usePanelCurrency()
  const { settings, hasRecord, loading, error, saveSettings } = useTimeSettings({ clinicId })
  const isReading = useInitialLoading(loading)
  const [choice, setChoice] = useState<Mode | null>(null)
  const [typed, setTyped] = useState<Partial<Record<Mode, string>>>({})
  const [invalid, setInvalid] = useState(false)
  const [saving, setSaving] = useState(false)

  const original: Mode = settings.monthly_profit_goal_cents ? 'profit' : 'revenue'
  const mode = choice ?? original
  const isProfit = mode === 'profit'
  const storedGoal = isProfit ? settings.monthly_profit_goal_cents : settings.monthly_goal_cents
  const value = typed[mode] ?? (storedGoal ? String(storedGoal / 100) : '')
  const goalCents = parseGoalCents(value)
  const plan = isProfit && basis ? profitPlan(goalCents, basis) : null
  const unavailable = isProfit && Boolean(goalCents) && !plan
  const isValid = goalCents !== null
  const symbol = format(0).replace(/[\d.,\s]/g, '')
  const canSave = !isReading && hasRecord && !saving && !unavailable && (mode === original || goalCents !== 0)

  useEffect(() => {
    if (invalid && isValid) setInvalid(false)
  }, [invalid, isValid])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    if (!canSave) return
    if (goalCents === null) {
      setInvalid(true)
      return
    }

    setSaving(true)
    const saved = await saveSettings(isProfit
      ? { monthly_profit_goal_cents: goalCents || null }
      : { monthly_goal_cents: goalCents || null })
    setSaving(false)
    if (saved) {
      if (isProfit) onSaved(null, goalCents || null)
      else onSaved(goalCents || null)
      onClose()
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose() }}>
      <DialogContent
        className="max-h-[95dvh] overflow-y-auto sm:max-w-[400px]"
        onCloseAutoFocus={(event) => {
          event.preventDefault()
          openedBy.current?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t(isProfit ? 'profitDescription' : 'description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {basis && (
            <div className="grid grid-cols-2 gap-2">
              {(['revenue', 'profit'] as const).map(option => (
                <Button
                  type="button"
                  key={option}
                  variant={mode === option ? 'default' : 'outline'}
                  aria-pressed={mode === option}
                  className="px-1"
                  onClick={() => { setChoice(option); setInvalid(false) }}
                  disabled={isReading || saving}
                >
                  {t(option)}
                </Button>
              ))}
            </div>
          )}
          <div className="space-y-2">
            <Label htmlFor="monthly-goal">{t(isProfit ? 'profitAmount' : 'goalAmount')}</Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true">
                {symbol}
              </span>
              <Input
                id="monthly-goal"
                inputMode="decimal"
                autoComplete="off"
                placeholder="0.00"
                className={symbol.length > 1 ? 'pl-14' : 'pl-7'}
                value={value}
                onChange={(event) => setTyped({ ...typed, [mode]: event.target.value })}
                readOnly={saving || isReading}
                aria-invalid={invalid}
                aria-describedby="monthly-goal-help"
              />
            </div>
            <p id="monthly-goal-help" className="text-xs text-muted-foreground" role={invalid ? 'alert' : undefined}>
              {invalid ? <span className={TEXT_TONES.bad}>{t('invalidGoal')}</span>
                : mode === original ? t('emptyHelp') : !goalCents ? t('switchHelp') : null}
            </p>
          </div>

          {unavailable && <p className={TEXT_TONES.bad} role="alert">{t('unavailable')}</p>}
          {plan && (
            <div aria-live="polite" className="space-y-1 rounded-lg bg-muted/50 p-3 text-sm tabular-nums">
              <p className="font-medium">{t('monthly', { amount: format(plan.revenueCents) })}</p>
              {plan.dailyCents && <p>{t('daily', { amount: format(plan.dailyCents), days: basis?.workDays })}</p>}
              {basis?.variableCostSource === 'fallback' && <p className="text-xs">{t('fallback')}</p>}
            </div>
          )}
          {!plan && breakEvenCents > 0 && (
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              <p className="text-muted-foreground">{t('breakEvenReference')}:</p>
              <p className="font-medium tabular-nums">{format(breakEvenCents)}</p>
            </div>
          )}

          {!isProfit && goalCents !== null && goalCents > 0 && goalCents < breakEvenCents && (
            <p className={cn('flex items-start gap-2 text-sm', TEXT_TONES.warning)}>
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {t('goalBelowBreakEven')}
            </p>
          )}

          {!isReading && !hasRecord && (
            <p role="alert" className={cn('text-sm', TEXT_TONES.bad)}>
              {error ? t('loadError') : t('needsTimeSettings')}
            </p>
          )}

          <DialogFooter className="gap-2 sm:gap-0">
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>
              {t('cancel')}
            </Button>
            <Button type="submit" disabled={!canSave}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden="true" />}
              <span>{saving ? t('saving') : t('save')}</span>
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
