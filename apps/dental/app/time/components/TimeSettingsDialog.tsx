'use client'

import { useEffect, useRef } from 'react'
import { useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { changedValues } from '@/app/assets/changed-values'
import { useDialogSave } from '@/app/assets/use-dialog-save'
import { FormModal } from '@/components/ui/form-modal'
import { useApi } from '@/hooks/use-api'
import type { TimeSettings } from '@/hooks/use-time-settings'
import type { DayPattern, WorkingDaysConfig } from '@/lib/calc/dates'
import { centsToPesos, pesosToCents } from '@/lib/money'
import { zSettingsTimeForm } from '@/lib/zod'
import { TimeSettingsForm, type TimeFormValues } from './TimeSettingsForm'
import { NO_WORKING_DAYS } from './WorkingDaysSelector'

interface TimeSettingsDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  settings: TimeSettings
  clinicId?: string
  /** The detection reads the treatments, which some roles cannot see */
  canDetectDays: boolean
  /** Only what the person changed */
  onSave: (changes: Partial<TimeSettings>) => Promise<boolean>
}

const LOOKBACK_DAYS = 60
const MIN_CONFIDENCE = 60

const toFormValues = (settings: TimeSettings): TimeFormValues => ({
  work_days: settings.work_days || '',
  hours_per_day: settings.hours_per_day || '',
  real_pct: settings.real_pct || '',
  monthly_goal_pesos: settings.monthly_goal_cents ? centsToPesos(settings.monthly_goal_cents) : '',
  working_days_config: settings.working_days_config ?? null,
})

// With several treatments a day the detection counts more than 100%, and the API rejects it
const limitDetected = (detected: NonNullable<WorkingDaysConfig['detected']>) => ({
  ...detected,
  confidence: Math.min(100, detected.confidence),
  pattern: Object.fromEntries(
    Object.entries(detected.pattern).map(([day, frequency]) => [day, Math.min(1, frequency)])
  ) as unknown as DayPattern,
})

export function TimeSettingsDialog({
  open,
  onOpenChange,
  settings,
  clinicId,
  canDetectDays,
  onSave,
}: TimeSettingsDialogProps) {
  const t = useTranslations('time')
  const tCommon = useTranslations('common')
  const { execute: detectDays } = useApi<{ detected: WorkingDaysConfig['detected'] }>(
    clinicId ? `/api/equilibrium/working-days?clinicId=${clinicId}&lookbackDays=${LOOKBACK_DAYS}` : null
  )

  const form = useForm<TimeFormValues, unknown, z.output<typeof zSettingsTimeForm>>({
    resolver: zodResolver(zSettingsTimeForm) as any,
    defaultValues: toFormValues(settings),
  })

  const shown = useRef(settings)
  // Only when it opens: a refresh in the background must not erase what is being typed
  useEffect(() => {
    if (!open) return
    shown.current = settings
    form.reset(toFormValues(settings))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const handleRefreshWorkingDays = async () => {
    const result = await detectDays({ updateState: false, showErrorToast: false })
    if (!result.success) {
      toast.error(t('workingDays.refreshError'))
      return
    }

    const detected = result.data?.detected && limitDetected(result.data.detected)
    if (!detected || detected.confidence < MIN_CONFIDENCE) {
      toast.info(t('workingDays.refreshEmpty', { days: LOOKBACK_DAYS }))
      return
    }

    form.setValue('working_days_config', { ...(form.getValues('working_days_config') ?? NO_WORKING_DAYS), detected })
    toast.success(t('workingDays.refreshFound'))
  }

  const save = useDialogSave(open, onSave, () => onOpenChange(false))
  const handleSave = (data: z.output<typeof zSettingsTimeForm>) => {
    const goalCents = pesosToCents(data.monthly_goal_pesos)
    const changes: TimeSettings = {
      work_days: data.work_days,
      hours_per_day: data.hours_per_day,
      real_pct: data.real_pct,
      monthly_goal_cents: goalCents > 0 ? goalCents : null,
      working_days_config: form.getValues('working_days_config'),
    }
    // Not with the settings of now: they may have changed from another device, and that would undo it
    return save(changedValues(changes, shown.current))
  }

  return (
    <FormModal
      open={open}
      onOpenChange={onOpenChange}
      title={t('time_settings')}
      description={t('subtitle')}
      onSubmit={form.handleSubmit(handleSave)}
      isSubmitting={form.formState.isSubmitting}
      submitLabel={tCommon('save')}
      cancelLabel={tCommon('cancel')}
      maxWidth="lg"
      // The default grid cuts the last button when the form is taller than the phone
      className="flex flex-col"
    >
      <TimeSettingsForm
        hasProfitGoal={Boolean(shown.current.monthly_profit_goal_cents)}
        form={form}
        onRefreshWorkingDays={canDetectDays ? handleRefreshWorkingDays : undefined}
      />
    </FormModal>
  )
}
