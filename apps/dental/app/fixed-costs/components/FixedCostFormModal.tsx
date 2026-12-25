'use client'

import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import { useDialogSave } from '@/app/assets/use-dialog-save'
import { FocusedContent } from '@/app/services/components/FocusedContent'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { useFieldError } from '@/components/pricing/use-field-error'
import { CategorySelect } from '@/components/ui/category-select'
import { FormGrid, FormSection, InputField, SelectField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import type { FixedCost, FixedCostChanges } from '@/hooks/use-fixed-costs'
import { toClinicDateISO } from '@/lib/date-utils'
import { formatCurrency } from '@/lib/money'
import type { FixedCostFrequency } from '@/lib/types'
import { cn } from '@/lib/utils'
import {
  changesToSend, fixedCostFormSchema, monthlyPlan, toFormValues, type FixedCostFormData, type FixedCostFormValues,
} from '../fixed-cost-form'
import { EffectiveFromField } from './EffectiveFromField'

const FREQUENCIES: FixedCostFrequency[] = ['monthly', 'weekly', 'biweekly', 'quarterly', 'yearly']

interface FixedCostFormModalProps {
  open: boolean
  /** The cost to change, null to add one */
  cost: FixedCost | null
  /** The name of a stored category */
  nameOf: (category: string) => string
  onClose: () => void
  /** All the fields for a new cost, only what changed for one that existed */
  onSave: (changes: Partial<FixedCostChanges>, newId?: string) => Promise<boolean>
}

export function FixedCostFormModal({ open, cost, nameOf, onClose, onSave }: FixedCostFormModalProps) {
  const t = useTranslations()
  const fieldError = useFieldError()
  const form = useForm<FixedCostFormValues, unknown, FixedCostFormData>({
    resolver: zodResolver(fixedCostFormSchema) as any,
    defaultValues: toFormValues(cost),
  })

  // Only when it opens: a refresh of the list must not erase what is being typed
  useEffect(() => {
    if (open) form.reset(toFormValues(cost))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const thisMonth = toClinicDateISO().slice(0, 7)
  const plan = monthlyPlan(form.watch(), cost, thisMonth)
  const { frequency, amount_pesos: typedAmount } = form.watch()
  const showsMonthly = frequency !== 'monthly' && Number(typedAmount) > 0
  const save = useDialogSave(open, onSave, onClose)
  const handleSave = (data: FixedCostFormData) => save(changesToSend(data, cost, thisMonth))

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => { if (!next) onClose() }}
      title={cost ? t('fixedCosts.edit') : t('fixedCosts.create')}
      description={t('fixedCosts.formHelp')}
      onSubmit={form.handleSubmit(handleSave)}
      isSubmitting={form.formState.isSubmitting}
      cancelLabel={t('common.cancel')}
      submitLabel={t('common.save')}
      // The default grid cuts the last button when the form is taller than the phone
      className="flex flex-col"
    >
      <FocusedContent onWheel={leaveNumberOnWheel}>
        <FormSection>
          <FormGrid columns={1}>
            <Controller
              control={form.control}
              name="category"
              render={({ field, fieldState }) => (
                <div
                  role="group"
                  aria-labelledby="fixed-cost-category-label"
                  // Where the form goes when the category is missing. The button arrives after its list.
                  ref={(group) => field.ref(group && { focus: () => (group.querySelector('button') ?? group).focus() })}
                  tabIndex={-1}
                  // The dialog that creates a category sends its own form, and React would send this one too
                  onSubmit={(event) => event.stopPropagation()}
                >
                  <span id="fixed-cost-category-label" className="text-sm font-medium mb-2 block">
                    {t('fixedCosts.category')} <span className="text-destructive">*</span>
                  </span>
                  <CategorySelect
                    type="fixed_costs"
                    value={field.value}
                    onValueChange={field.onChange}
                    // A category that is not in the list is still the one of this cost
                    placeholder={field.value ? nameOf(field.value) : t('categories.selectCategory')}
                    // A long name takes more lines instead of leaving the field or being cut
                    className={cn(
                      'h-auto min-h-11 sm:h-auto py-2 text-left [overflow-wrap:anywhere] [&>span]:whitespace-normal',
                      fieldState.error && 'border-destructive'
                    )}
                  />
                  {fieldState.error && (
                    <p className="text-sm text-destructive mt-1">{fieldError(fieldState.error.message)}</p>
                  )}
                </div>
              )}
            />

            <Controller
              control={form.control}
              name="concept"
              render={({ field, fieldState }) => (
                <InputField
                  {...field}
                  label={t('fixedCosts.concept')}
                  placeholder={t('fixedCosts.conceptPlaceholder')}
                  error={fieldError(fieldState.error?.message)}
                  required
                />
              )}
            />

            <Controller
              control={form.control}
              name="frequency"
              render={({ field }) => (
                <SelectField
                  label={t('fixedCosts.frequency.label')}
                  value={field.value}
                  onChange={field.onChange}
                  options={FREQUENCIES.map((frequency) => ({
                    value: frequency,
                    label: t(`fixedCosts.frequency.${frequency}`),
                  }))}
                  helperText={t('fixedCosts.frequency.helper')}
                  required
                />
              )}
            />

            <Controller
              control={form.control}
              name="amount_pesos"
              render={({ field, fieldState }) => (
                <InputField
                  {...field}
                  type="number"
                  step="any"
                  label={t('fixedCosts.amount')}
                  placeholder={t('validation.placeholders.amount')}
                  // The list shows what it takes in a month, not the amount of the receipt
                  helperText={showsMonthly ? t('fixedCosts.countsAs', { amount: formatCurrency(plan.amountCents) }) : undefined}
                  error={fieldError(fieldState.error?.message)}
                  required
                />
              )}
            />

            <EffectiveFromField
              cost={cost}
              amountCents={plan.amountCents}
              value={plan.effectiveFrom}
              thisMonth={thisMonth}
              onChange={(month) => form.setValue('effective_from', month)}
            />
          </FormGrid>
        </FormSection>
      </FocusedContent>
    </FormModal>
  )
}
