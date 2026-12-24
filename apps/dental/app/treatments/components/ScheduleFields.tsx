'use client'

import { useEffect, useState } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { AlertTriangle } from 'lucide-react'
import { FormGrid, InputField } from '@/components/ui/form-field'
import { isOnlineRequest, type ConflictDetail } from '@/lib/calendar/conflict-detection'
import { useClinicId } from '@/lib/patients/use-clinic-id'
import { isFutureDate, type TreatmentFormData } from '../treatment-form-values'
import { FIELD_HEIGHT } from './PickerField'

/** An empty box is a missing number, not a zero */
export const readNumber = (value: unknown) => (value === '' ? undefined : Number(value))

interface ScheduleFieldsProps {
  form: UseFormReturn<TreatmentFormData>
  showQuantityField: boolean
  /** The treatment being edited, which does not clash with itself */
  treatmentId?: string
  /** The form of a new one, which does not clash with what it saved */
  requestId: { current?: string }
  readOnly: boolean
  onMinutesChange: (minutes: number | undefined) => void
  errorText: (field: keyof TreatmentFormData) => string | undefined
}

export function ScheduleFields({
  form,
  showQuantityField,
  treatmentId,
  requestId,
  readOnly,
  onMinutesChange,
  errorText,
}: ScheduleFieldsProps) {
  const t = useTranslations()
  const { control } = form
  const date = useWatch({ control, name: 'treatment_date' })
  const time = useWatch({ control, name: 'treatment_time' })
  const minutes = useWatch({ control, name: 'minutes' })
  const quantity = useWatch({ control, name: 'quantity' })
  const status = useWatch({ control, name: 'status' })
  const needsTime = isFutureDate(date)
  const { checking, conflicts } = useScheduleConflicts({
    date,
    time: status === 'pending' && !readOnly ? time : undefined,
    minutes,
    treatmentId,
    requestId,
  })

  return (
    <>
      <FormGrid columns={showQuantityField ? 4 : 3}>
        <InputField
          id="treatment-treatment_date"
          label={t('treatments.fields.date')}
          type="date"
          className={FIELD_HEIGHT}
          {...form.register('treatment_date')}
          error={errorText('treatment_date')}
          required
        />

        <InputField
          id="treatment-treatment_time"
          label={t('treatments.fields.time')}
          type="time"
          className={FIELD_HEIGHT}
          {...form.register('treatment_time')}
          error={errorText('treatment_time')}
          helperText={needsTime ? t('settings.calendar.timeRequired') : t('treatments.timeHelp')}
          required={needsTime}
        />

        <InputField
          id="treatment-minutes"
          label={t('fields.duration')}
          type="number"
          className={FIELD_HEIGHT}
          value={minutes ?? ''}
          onChange={(value: unknown) => onMinutesChange(readNumber(value))}
          placeholder="30"
          step="any"
          helperText={t('treatments.minutesHelp')}
          error={errorText('minutes')}
          required
        />

        {showQuantityField && (
          <InputField
            id="treatment-quantity"
            label={t('treatments.fields.multiplier')}
            type="number"
            className={FIELD_HEIGHT}
            value={quantity ?? ''}
            onChange={(value: unknown) => form.setValue('quantity', readNumber(value), { shouldDirty: true })}
            placeholder="1"
            step="any"
            helperText={t('treatments.multiplierHelp')}
            error={errorText('quantity')}
          />
        )}
      </FormGrid>

      <div aria-live="polite">
        {conflicts.length > 0 && <ConflictWarning conflicts={conflicts} />}
        {checking && conflicts.length === 0 && (
          <p className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="h-3 w-3 animate-spin rounded-full border-2 border-primary border-t-transparent" />
            {t('treatments.checkingSchedule')}
          </p>
        )}
      </div>
    </>
  )
}

function ConflictWarning({ conflicts }: { conflicts: ConflictDetail[] }) {
  const t = useTranslations()

  return (
    <div className="rounded-lg border border-red-200 bg-red-50 p-4 dark:border-red-800 dark:bg-red-900/20">
      <div className="flex items-start gap-3">
        <AlertTriangle className="mt-0.5 h-5 w-5 flex-shrink-0 text-red-500" />
        <div className="min-w-0 flex-1">
          <p className="font-medium text-red-800 dark:text-red-200">{t('settings.calendar.conflictWarning')}</p>
          <ul className="mt-2 list-disc space-y-1 pl-4 text-sm text-red-700 dark:text-red-300">
            {conflicts.map((conflict) => (
              <li key={conflict.appointmentId} className="break-words">
                {conflict.startTime.slice(0, 5)} {conflict.patientName || t('treatments.errors.anotherPatient')}
                {conflict.serviceName && <span>{` (${conflict.serviceName})`}</span>}
                {isOnlineRequest(conflict.appointmentId) && <span>{`. ${t('treatments.onlineRequest')}`}</span>}
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-red-600 dark:text-red-400">{t('settings.calendar.conflictSuggestion')}</p>
        </div>
      </div>
    </div>
  )
}

interface Schedule {
  date?: string
  time?: string
  minutes?: number
  treatmentId?: string
  requestId: { current?: string }
}

/** Asks who already has that time, half a second after the person stops typing */
function useScheduleConflicts({ date, time, minutes, treatmentId, requestId }: Schedule) {
  const clinicId = useClinicId()
  const [state, setState] = useState<{ checking: boolean; conflicts: ConflictDetail[] }>({
    checking: false,
    conflicts: [],
  })

  useEffect(() => {
    if (!date || !time) {
      setState({ checking: false, conflicts: [] })
      return
    }

    const controller = new AbortController()
    const finish = (conflicts: ConflictDetail[]) => {
      // The answer for an hour that was already changed must not cover the current one
      if (!controller.signal.aborted) setState({ checking: false, conflicts })
    }
    const timer = setTimeout(async () => {
      setState((current) => ({ ...current, checking: true }))
      try {
        const response = await fetch('/api/treatments/check-conflicts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            clinic_id: clinicId,
            date,
            time,
            duration_minutes: Math.max(1, Math.round(minutes || 30)),
            exclude_id: treatmentId,
            request_id: requestId.current,
          }),
          signal: controller.signal,
        })
        finish(response.ok ? (await response.json()).conflicts ?? [] : [])
      } catch {
        // Only a warning ahead of time: the server checks again when saving
        finish([])
      }
    }, 500)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [clinicId, date, time, minutes, treatmentId, requestId])

  return state
}
