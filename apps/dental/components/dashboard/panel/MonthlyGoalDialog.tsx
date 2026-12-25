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
import { cn } from '@/lib/utils'
import { parseGoalCents } from './goal-amount'
import { usePanelCurrency } from './PanelCurrency'
import { TEXT_TONES } from './tones'
import { useInitialLoading } from './use-initial-loading'

interface MonthlyGoalDialogProps {
  clinicId: string
  breakEvenCents: number
  onClose: () => void
  onSaved: (goalCents: number | null) => void
  /** Button that opened the dialog, it gets the focus back. */
  openedBy: RefObject<HTMLButtonElement>
}

/**
 * Mounted only while it is open. Saving the goal writes the whole time settings
 * record, so the button waits until the current one has been read. While it
 * saves nothing can be changed or closed: a correction made then would be lost.
 */
export function MonthlyGoalDialog({ clinicId, breakEvenCents, onClose, onSaved, openedBy }: MonthlyGoalDialogProps) {
  const t = useTranslations('dashboardComponents.breakEvenProgress.editGoal')
  const { format } = usePanelCurrency()
  const { settings, hasRecord, loading, error, saveSettings } = useTimeSettings({ clinicId })
  const isReading = useInitialLoading(loading)
  const [typed, setTyped] = useState<string | null>(null)
  const [invalid, setInvalid] = useState(false)
  const [saving, setSaving] = useState(false)

  const storedGoal = settings.monthly_goal_cents ? String(settings.monthly_goal_cents / 100) : ''
  const value = typed ?? storedGoal
  const goalCents = parseGoalCents(value)
  const isValid = goalCents !== null
  const symbol = format(0).replace(/[\d.,\s]/g, '')
  const canSave = !isReading && hasRecord && !saving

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
    const saved = await saveSettings({ monthly_goal_cents: goalCents || null })
    setSaving(false)
    if (saved) {
      onSaved(goalCents || null)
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
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="monthly-goal">{t('goalAmount')}</Label>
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
                onChange={(event) => setTyped(event.target.value)}
                readOnly={saving}
                aria-invalid={invalid}
                aria-describedby="monthly-goal-help"
              />
            </div>
            <p id="monthly-goal-help" className="text-xs text-muted-foreground" role={invalid ? 'alert' : undefined}>
              {invalid ? <span className={TEXT_TONES.bad}>{t('invalidGoal')}</span> : t('emptyHelp')}
            </p>
          </div>

          {/* Without fixed costs nobody knows how much it is */}
          {breakEvenCents > 0 && (
            <div className="rounded-lg bg-muted/50 p-3 text-sm">
              <p className="text-muted-foreground">{t('breakEvenReference')}:</p>
              <p className="font-medium tabular-nums">{format(breakEvenCents)}</p>
            </div>
          )}

          {goalCents !== null && goalCents > 0 && goalCents < breakEvenCents && (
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
