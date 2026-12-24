'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useForm, type Resolver } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import type { z } from 'zod'
import { ProductivityNotice } from '@/app/time/components/ScheduleNotice'
import { useFieldError } from '@/components/pricing/use-field-error'
import { Button } from '@/components/ui/button'
import { zSettingsTimeForm } from '@/lib/zod'
import { useClinicApi } from './call-api'
import { useProblemText } from './use-problem-text'
import { WizardField } from './WizardField'
import { WizardForm } from './WizardForm'

// Same limits as the time screen. The goal is left out, so the API keeps the stored one.
const scheduleSchema = zSettingsTimeForm.pick({ work_days: true, hours_per_day: true, real_pct: true })

type Schedule = z.output<typeof scheduleSchema>
type TypedSchedule = Record<keyof Schedule, string>

interface ScheduleStepProps {
  onSaved: () => void
  onCancel: () => void
}

/** Working time of the clinic, for whoever creates a service before filling it in. */
export function ScheduleStep({ onSaved, onCancel }: ScheduleStepProps) {
  const t = useTranslations()
  const fieldError = useFieldError()
  const problemText = useProblemText()
  const callApi = useClinicApi()
  const [problem, setProblem] = useState<string | null>(null)
  const { register, handleSubmit, formState, watch } = useForm<TypedSchedule, unknown, Schedule>({
    // The schema turns what was typed into numbers
    resolver: zodResolver(scheduleSchema) as unknown as Resolver<TypedSchedule, unknown, Schedule>,
    defaultValues: { work_days: '', hours_per_day: '', real_pct: '' },
  })
  const { errors, isSubmitting } = formState

  const save = handleSubmit(async (schedule) => {
    setProblem(null)
    const result = await callApi('/api/settings/time', 'POST', schedule)
    if (result.ok) onSaved()
    else setProblem(problemText(result, t('time.messages.saveError')))
  })

  return (
    <WizardForm onSubmit={save} onChange={() => setProblem(null)} busy={isSubmitting}>
      <p className="text-sm text-muted-foreground">{t('services.wizard.schedule_missing')}</p>
      <div className="grid gap-4">
        <WizardField label={t('time.work_days_per_month')} type="number" inputMode="numeric" placeholder="22" error={fieldError(errors.work_days?.message)} {...register('work_days')} />
        <WizardField label={t('time.hours_per_day')} type="number" inputMode="decimal" step="any" placeholder="7" error={fieldError(errors.hours_per_day?.message)} {...register('hours_per_day')} />
        <div>
          <WizardField label={t('time.productivity_percentage')} type="number" inputMode="decimal" step="any" placeholder="70" error={fieldError(errors.real_pct?.message)} {...register('real_pct')} />
          <ProductivityNotice percent={watch('real_pct')} />
        </div>
      </div>
      {problem && <p role="alert" className="text-sm text-destructive">{problem}</p>}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onCancel}>{t('common.cancel')}</Button>
        <Button type="submit" className="aria-disabled:opacity-50" aria-disabled={isSubmitting}>{t(isSubmitting ? 'common.saving' : 'common.save')}</Button>
      </div>
    </WizardForm>
  )
}
