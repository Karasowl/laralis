'use client'

import { useEffect } from 'react'
import { Controller, useForm } from 'react-hook-form'
import { zodResolver } from '@hookform/resolvers/zod'
import { useTranslations } from 'next-intl'
import type { z } from 'zod'
import { changedValues } from '@/app/assets/changed-values'
import { useDialogSave } from '@/app/assets/use-dialog-save'
import { FocusedContent } from '@/app/services/components/FocusedContent'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { useFieldError } from '@/components/pricing/use-field-error'
import { CategorySelect } from '@/components/ui/category-select'
import { FormGrid, FormSection, InputField, SelectField } from '@/components/ui/form-field'
import { FormModal } from '@/components/ui/form-modal'
import type { FixedCost, FixedCostChanges } from '@/hooks/use-fixed-costs'
import { centsToPesos } from '@/lib/money'
import type { FixedCostFrequency } from '@/lib/types'
import { cn } from '@/lib/utils'
import { zFixedCostForm } from '@/lib/zod'
import { toMonthlyCents } from '../monthly-amount'

const FREQUENCIES: FixedCostFrequency[] = ['monthly', 'weekly', 'biweekly', 'quarterly', 'yearly']

/** The amount stays as the person typed it. The schema converts it to cents when saving. */
interface FixedCostFormValues {
  category: string
  concept: string
  frequency: FixedCostFrequency
  amount_pesos: string | number
}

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

// A stored cost is already the amount of one month, so it always opens as monthly
const toFormValues = (cost: FixedCost | null): FixedCostFormValues => ({
  category: cost?.category ?? '',
  concept: cost?.concept ?? '',
  frequency: 'monthly',
  amount_pesos: cost ? centsToPesos(cost.amount_cents) : '',
})

export function FixedCostFormModal({ open, cost, nameOf, onClose, onSave }: FixedCostFormModalProps) {
  const t = useTranslations()
  const fieldError = useFieldError()
  const form = useForm<FixedCostFormValues, unknown, z.output<typeof zFixedCostForm>>({
    resolver: zodResolver(zFixedCostForm) as any,
    defaultValues: toFormValues(cost),
  })

  // Only when it opens: a refresh of the list must not erase what is being typed
  useEffect(() => {
    if (open) form.reset(toFormValues(cost))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  const save = useDialogSave(open, onSave, onClose)
  const handleSave = (data: z.output<typeof zFixedCostForm>) => {
    const changes: FixedCostChanges = {
      category: data.category,
      concept: data.concept,
      // The schema already turned the pesos into cents
      amount_cents: toMonthlyCents(data.amount_pesos, data.frequency),
    }
    return save(cost ? changedValues(changes, cost) : changes)
  }

  return (
    <FormModal
      open={open}
      onOpenChange={(next) => { if (!next) onClose() }}
      title={cost ? t('fixedCosts.edit') : t('fixedCosts.create')}
      description={t('fixedCosts.subtitle')}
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
                  error={fieldError(fieldState.error?.message)}
                  required
                />
              )}
            />
          </FormGrid>
        </FormSection>
      </FocusedContent>
    </FormModal>
  )
}
