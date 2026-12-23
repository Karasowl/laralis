'use client'

import { Controller, type UseFormReturn } from 'react-hook-form'
import { FormGrid, InputField, SelectField } from '@/components/ui/form-field'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useFieldError } from '@/components/pricing/use-field-error'
import { getDefaultRecurrenceDay, RECURRENCE_INTERVAL_VALUES } from '@/lib/calc/expense-recurrence'
import type { ExpenseFormData, RecurrenceInterval } from '@/lib/types/expenses'

interface ExpenseRecurrenceFieldsProps {
  form: UseFormReturn<ExpenseFormData>
  t: (key: string) => string
  /** The daily job created this expense, so the repetition belongs to another one */
  isGenerated: boolean
}

export function ExpenseRecurrenceFields({ form, t, isGenerated }: ExpenseRecurrenceFieldsProps) {
  const fieldError = useFieldError()
  const interval = form.watch('recurrence_interval') || 'monthly'

  if (isGenerated) {
    return <p className="text-sm text-muted-foreground">{t('form.fields.generatedHelp')}</p>
  }

  const setRepetition = (next?: RecurrenceInterval) => {
    form.setValue('recurrence_interval', next)
    // Weekly and yearly expenses follow the date of the expense, only the monthly ones have a day
    form.setValue(
      'recurrence_day',
      next === 'monthly' ? getDefaultRecurrenceDay(form.getValues('expense_date'), next) : undefined
    )
    form.clearErrors('recurrence_day')
  }

  return (
    <>
      <Controller
        control={form.control}
        name="is_recurring"
        render={({ field }) => (
          <div className="flex min-h-11 items-center gap-2">
            <Checkbox
              id="expense-is-recurring"
              checked={field.value}
              onCheckedChange={(checked) => {
                field.onChange(Boolean(checked))
                setRepetition(checked ? 'monthly' : undefined)
              }}
            />
            <Label htmlFor="expense-is-recurring" className="flex min-h-11 flex-1 items-center text-sm">
              {t('form.fields.isRecurring')}
            </Label>
          </div>
        )}
      />
      {form.watch('is_recurring') && (
        <FormGrid columns={2}>
          <SelectField
            label={t('form.fields.recurrenceInterval')}
            value={interval}
            onChange={(value) => setRepetition(value as RecurrenceInterval)}
            options={RECURRENCE_INTERVAL_VALUES.map((value) => ({
              value,
              label: t(`form.fields.recurrenceInterval${value[0].toUpperCase()}${value.slice(1)}`),
            }))}
            helperText={interval === 'monthly' ? undefined : t(`form.fields.${interval}Help`)}
          />
          {interval === 'monthly' && (
            <Controller
              control={form.control}
              name="recurrence_day"
              render={({ field, fieldState }) => (
                <InputField
                  ref={field.ref}
                  type="number"
                  label={t('form.fields.recurrenceDay')}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  min={1}
                  max={31}
                  step={1}
                  helperText={t('form.fields.recurrenceDayHelp')}
                  error={fieldError(fieldState.error?.message)}
                />
              )}
            />
          )}
        </FormGrid>
      )}
    </>
  )
}
