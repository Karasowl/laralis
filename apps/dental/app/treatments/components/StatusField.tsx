'use client'

import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { cn } from '@/lib/utils'
import { moneyWithStatus } from '../form-money'
import type { TreatmentFormData } from '../treatment-form-values'
import { FIELD_HEIGHT } from './PickerField'

const STATUSES = ['pending', 'completed', 'cancelled'] as const

interface StatusFieldProps {
  form: UseFormReturn<TreatmentFormData>
  errorText: (field: keyof TreatmentFormData) => string | undefined
  isNew: boolean
  isRefunded: boolean
}

export function StatusField({ form, errorText, isNew, isRefunded }: StatusFieldProps) {
  const t = useTranslations()
  const status = useWatch({ control: form.control, name: 'status' })
  const error = errorText('status')
  const message = error || (isRefunded && t('treatments.refund.alreadyRefunded'))

  const change = (value: string) => {
    const next = value as TreatmentFormData['status']
    const money = moneyWithStatus(form.getValues(), next, isNew)
    form.setValue('paid', money.paid)
    form.setValue('pending_balance', money.pending_balance)
    form.setValue('status', next, { shouldDirty: true, shouldValidate: true })
  }

  return (
    <div>
      <Label htmlFor="treatment-status" className="text-xs font-medium sm:text-sm">
        {t('treatments.fields.status')}
        <span className="ml-1 text-destructive">*</span>
      </Label>
      <Select value={status} onValueChange={change} disabled={isRefunded}>
        <SelectTrigger
          id="treatment-status"
          aria-invalid={Boolean(error)}
          aria-describedby={message ? 'treatment-status-help' : undefined}
          className={cn('mt-1', FIELD_HEIGHT, error && 'border-destructive focus:ring-destructive')}
        >
          <SelectValue placeholder={t('treatments.selectStatus')} />
        </SelectTrigger>
        <SelectContent>
          {STATUSES.map((value) => (
            <SelectItem key={value} value={value}>
              {/* With the page translated by the browser, a loose text here took the whole screen away */}
              <span>{t(`treatments.states.${isRefunded ? 'refunded' : value}`)}</span>
            </SelectItem>
          ))}
        </SelectContent>
      </Select>
      {message && (
        <p id="treatment-status-help" className={cn('mt-1', error ? 'text-sm text-destructive' : 'text-xs text-muted-foreground')}>
          {message}
        </p>
      )}
    </div>
  )
}
