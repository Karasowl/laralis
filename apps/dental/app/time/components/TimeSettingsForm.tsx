'use client'

import { Controller, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { FocusedContent } from '@/app/services/components/FocusedContent'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { useFieldError } from '@/components/pricing/use-field-error'
import { FormSection, FormGrid, InputField } from '@/components/ui/form-field'
import type { WorkingDaysConfig } from '@/lib/calc/dates'
import { DaysNotice, ProductivityNotice } from './ScheduleNotice'
import { WorkingDaysSelector } from './WorkingDaysSelector'

/** The numbers stay as the person typed them. The schema converts them when saving. */
export interface TimeFormValues {
  work_days: string | number
  hours_per_day: string | number
  real_pct: string | number
  monthly_goal_pesos: string | number
  working_days_config: WorkingDaysConfig | null
}

interface TimeSettingsFormProps {
  form: UseFormReturn<TimeFormValues, unknown, any>
  onRefreshWorkingDays?: () => Promise<void>
}

type NumberFieldName = Exclude<keyof TimeFormValues, 'working_days_config'>

export function TimeSettingsForm({ form, onRefreshWorkingDays }: TimeSettingsFormProps) {
  const t = useTranslations('time')
  const v = useTranslations('validation')
  const fieldError = useFieldError()
  const [written, percent, weekdays] = form.watch(['work_days', 'real_pct', 'working_days_config'])
  // Next to the number and next to the days, because a phone never shows both at once
  const daysNotice = <DaysNotice written={written} weekdays={weekdays} />

  const numberField = (
    name: NumberFieldName,
    texts: { label: string; placeholder: string; helperText?: string }
  ) => (
    <Controller
      control={form.control}
      name={name}
      render={({ field, fieldState }) => (
        // step="any" lets the browser accept 7.5 hours or a goal of 85,250
        <InputField {...field} {...texts} type="number" step="any" error={fieldError(fieldState.error?.message)} />
      )}
    />
  )

  return (
    <FocusedContent onWheel={leaveNumberOnWheel}>
      <FormSection title={t('work_configuration')}>
        <FormGrid columns={1}>
          <div>
            {numberField('work_days', {
              label: t('work_days_per_month'),
              placeholder: v('placeholders.defaultDays20'),
            })}
            {daysNotice}
          </div>
          {numberField('hours_per_day', {
            label: t('hours_per_day'),
            placeholder: v('placeholders.defaultHours7'),
            helperText: t('min_hours_help'),
          })}
          <div>
            {numberField('real_pct', {
              label: t('productivity_percentage'),
              placeholder: v('placeholders.defaultPercentage80'),
            })}
            <ProductivityNotice percent={percent} />
          </div>
        </FormGrid>

        <div className="mt-4 p-3 bg-muted rounded-lg">
          <p className="text-sm text-muted-foreground">
            {t('settings_explanation')}
          </p>
        </div>
      </FormSection>

      <FormSection title={t('monthly_goal_section')} className="mt-6">
        <FormGrid columns={1}>
          {numberField('monthly_goal_pesos', {
            label: t('monthly_goal'),
            placeholder: t('monthly_goal_placeholder'),
            helperText: t('monthly_goal_help'),
          })}
        </FormGrid>
        <div className="mt-4 p-3 bg-muted rounded-lg">
          <p className="text-sm text-muted-foreground">
            {t('monthly_goal_explanation')}
          </p>
        </div>
      </FormSection>

      <div className="mt-6">
        <Controller
          control={form.control}
          name="working_days_config"
          render={({ field }) => (
            <WorkingDaysSelector
              value={field.value}
              onChange={field.onChange}
              onRefreshPattern={onRefreshWorkingDays}
            />
          )}
        />
        {daysNotice}
      </div>
    </FocusedContent>
  )
}
