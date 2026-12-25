'use client'

import { useMemo, type ChangeEvent } from 'react'
import { useTranslations } from 'next-intl'
import { useForm, Controller } from 'react-hook-form'
import { FormGrid, FormSection, InputField, SelectField, TextareaField } from '@/components/ui/form-field'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { useFieldError } from '@/components/pricing/use-field-error'
import { getDefaultRecurrenceDay } from '@/lib/calc/expense-recurrence'
import {
  type ExpenseFormData,
  type ExpenseWithRelations,
  ALL_EXPENSE_CATEGORIES,
  EXPENSE_CATEGORIES,
  isVariablePurchase,
} from '@/lib/types/expenses'
import { ExpensePurchaseFields } from './ExpensePurchaseFields'
import { ExpenseRecurrenceFields } from './ExpenseRecurrenceFields'
import { RemoteSelectField } from './RemoteSelectField'
import { RepeatedAmountNotice } from './RepeatedAmountNotice'
import { useExpenseLabels } from './useExpenseLabels'
import type { FailedLists } from './useExpenseOptions'

interface Option {
  value: string
  label: string
}

/** Of the list of campaigns, for an expense that has parts */
const SHARED = 'shared'

interface ExpenseFormProps {
  form: ReturnType<typeof useForm<ExpenseFormData>>
  t: (key: string) => string
  /** The expense that is being edited, nothing when it is a new one */
  expense?: ExpenseWithRelations | null
  categoryOptions: Option[]
  getSubcategoriesForCategory: (categoryName: string) => Option[]
  supplyOptions: Option[]
  campaignOptions: Option[]
  fixedCostOptions: Option[]
  failedLists: FailedLists
}

export function ExpenseForm({
  form,
  t,
  expense,
  categoryOptions,
  getSubcategoriesForCategory,
  supplyOptions,
  campaignOptions,
  fixedCostOptions,
  failedLists,
}: ExpenseFormProps) {
  const tRoot = useTranslations()
  const fieldError = useFieldError()
  const { getCategoryLabel, getSubcategoryLabel } = useExpenseLabels()
  const selectedCategory = form.watch('category')
  // Its parts are changed next to the return of the campaigns. Here it can only become whole of one, or of none
  const shares = expense?.campaign_shares ?? []
  const keepsShares = shares.length > 0 && form.watch('campaign_shares') === undefined
  const selectedCampaign = form.watch('campaign_id') || (keepsShares ? SHARED : 'none')
  const selectedFixedCost = form.watch('related_fixed_cost_id') || 'none'

  // Calculate subcategories dynamically based on selected category
  const subcategoryOptions = useMemo(
    () => getSubcategoriesForCategory(selectedCategory || ''),
    [selectedCategory, getSubcategoriesForCategory]
  )

  // An expense keeps what it had although the clinic has removed it since, or its list did not arrive
  const withCurrent = (options: Option[], value?: string, label = value) =>
    !value || !label || options.some((option) => option.value === value) ? options : [...options, { value, label }]
  const keptLink = t('form.fields.keptLink')
  // Also the one that is going to be saved, which a new expense brings before the list arrives
  const categoriesToChoose = [expense?.category, selectedCategory].reduce(
    (options, value) => withCurrent(options, value, getCategoryLabel(value)),
    categoryOptions
  )

  return (
    <div className="space-y-6" onWheel={leaveNumberOnWheel}>
      {expense?.asset && (
        <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-sm text-amber-700 dark:border-amber-800 dark:bg-amber-950/20 dark:text-amber-300">
          {tRoot('expenses.form.boughtAsset', { name: expense.asset.name })}
        </p>
      )}
      <FormSection title={t('form.sections.basic')}>
        <FormGrid columns={2}>
          <Controller
            control={form.control}
            name="expense_date"
            render={({ field, fieldState }) => (
              <InputField
                ref={field.ref}
                type="date"
                label={t('form.fields.date')}
                value={field.value}
                onChange={(event: ChangeEvent<HTMLInputElement>) => {
                  // The day of the repetition follows the date until the person writes another day
                  const follows = Number(form.getValues('recurrence_day')) === getDefaultRecurrenceDay(field.value, 'monthly')
                  field.onChange(event)
                  if (follows) form.setValue('recurrence_day', getDefaultRecurrenceDay(form.getValues('expense_date'), 'monthly'))
                }}
                // Only keeps the year in four digits. The schema says what is wrong with a date.
                max="9999-12-31"
                error={fieldError(fieldState.error?.message)}
                required
              />
            )}
          />
          <Controller
            control={form.control}
            name="amount_pesos"
            render={({ field, fieldState }) => (
              <div>
                <InputField
                  ref={field.ref}
                  type="number"
                  label={t('form.fields.amount')}
                  value={field.value ?? ''}
                  onChange={field.onChange}
                  // Without limits, so the browser does not answer first in its own words
                  step="any"
                  error={fieldError(fieldState.error?.message)}
                  required
                />
                {expense?.is_recurring && form.watch('is_recurring') && (
                  <RepeatedAmountNotice expense={expense} amount={field.value} />
                )}
              </div>
            )}
          />
          <Controller
            control={form.control}
            name="description"
            render={({ field, fieldState }) => (
              <InputField
                ref={field.ref}
                label={t('form.fields.description')}
                value={field.value}
                onChange={field.onChange}
                placeholder={t('form.fields.descriptionPlaceholder')}
                error={fieldError(fieldState.error?.message)}
              />
            )}
          />
          <Controller
            control={form.control}
            name="vendor"
            render={({ field, fieldState }) => (
              <InputField
                ref={field.ref}
                label={t('form.fields.vendor')}
                value={field.value}
                onChange={field.onChange}
                placeholder={t('form.fields.vendorPlaceholder')}
                error={fieldError(fieldState.error?.message)}
              />
            )}
          />
          <Controller
            control={form.control}
            name="invoice_number"
            render={({ field, fieldState }) => (
              <InputField
                ref={field.ref}
                label={t('form.fields.invoice')}
                value={field.value}
                onChange={field.onChange}
                error={fieldError(fieldState.error?.message)}
              />
            )}
          />
        </FormGrid>
        <Controller
          control={form.control}
          name="notes"
          render={({ field, fieldState }) => (
            <TextareaField
              ref={field.ref}
              id="expense-notes"
              label={t('form.fields.notes')}
              value={field.value || ''}
              onChange={field.onChange}
              error={fieldError(fieldState.error?.message)}
              rows={3}
            />
          )}
        />
      </FormSection>

      <FormSection title={t('form.sections.classification')}>
        <FormGrid columns={2}>
          <RemoteSelectField
            label={t('form.fields.category')}
            value={form.watch('category')}
            onChange={(value) => {
              form.setValue('category', value, { shouldValidate: form.formState.isSubmitted })
              // They belong to the category that was chosen before
              form.setValue('subcategory', '')
              if (value !== EXPENSE_CATEGORIES.MARKETING) form.setValue('campaign_id', undefined)
            }}
            options={categoriesToChoose}
            placeholder={t('form.fields.categoryPlaceholder')}
            required
            error={fieldError(form.formState.errors.category?.message)}
            failedTitle={tRoot('services.categories_error')}
            onRetry={failedLists.categories}
          />
          <RemoteSelectField
            label={t('form.fields.subcategory')}
            value={form.watch('subcategory') || 'none'}
            onChange={(value) => form.setValue('subcategory', value === 'none' ? '' : value)}
            options={withCurrent(
              [{ value: 'none', label: t('form.fields.subcategoryNone') }, ...subcategoryOptions],
              selectedCategory === expense?.category ? expense?.subcategory : undefined,
              getSubcategoryLabel(expense?.subcategory)
            )}
          />
          {selectedCategory === EXPENSE_CATEGORIES.MARKETING && (
            <RemoteSelectField
              label={t('form.fields.campaign')}
              value={selectedCampaign}
              onChange={(value) => {
                form.setValue('campaign_id', value === 'none' || value === SHARED ? undefined : value)
                if (shares.length > 0) form.setValue('campaign_shares', value === SHARED ? undefined : null)
              }}
              options={withCurrent(
                shares.length > 0
                  ? [{ value: SHARED, label: t(`form.fields.${shares.length > 1 ? 'sharedCampaigns' : 'partOfCampaign'}`) }, ...campaignOptions]
                  : campaignOptions,
                expense?.campaign_id,
                keptLink
              )}
              helperText={t(`form.fields.${selectedCampaign === SHARED ? 'sharedCampaignsHelp' : 'campaignHelp'}`)}
              failedTitle={t('messages.campaignsLoadError')}
              onRetry={failedLists.campaigns}
            />
          )}
        </FormGrid>
        <ExpenseRecurrenceFields
          form={form}
          t={t}
          isGenerated={Boolean(expense?.parent_expense_id) && !expense?.parent_deleted && !expense?.is_recurring}
        />
      </FormSection>

      <FormSection title={t('form.sections.compare')}>
        <FormGrid columns={2}>
          <Controller
            control={form.control}
            name="is_variable"
            render={({ field }) => (
              <div>
                <div className="flex min-h-11 items-center gap-2">
                  <Checkbox
                    id="expense-is-variable"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(Boolean(checked))}
                  />
                  <Label htmlFor="expense-is-variable" className="flex min-h-11 flex-1 items-center text-sm">
                    {t('fields.is_variable')}
                  </Label>
                </div>
                <p className="text-xs text-muted-foreground">{t('form.fields.expenseCategoryHelp')}</p>
              </div>
            )}
          />

          <SelectField
            label={t('fields.expense_category')}
            value={form.watch('expense_category') || 'other'}
            onChange={(value) => {
              form.setValue('expense_category', value)
              form.setValue('is_variable', isVariablePurchase(form.getValues()))
            }}
            options={[
              { value: ALL_EXPENSE_CATEGORIES.MATERIALS, label: t('expenseCategories.materials') },
              { value: ALL_EXPENSE_CATEGORIES.LAB_FEES, label: t('expenseCategories.lab_fees') },
              { value: ALL_EXPENSE_CATEGORIES.SUPPLIES_DENTAL, label: t('expenseCategories.supplies_dental') },
              { value: ALL_EXPENSE_CATEGORIES.RENT, label: t('expenseCategories.rent') },
              { value: ALL_EXPENSE_CATEGORIES.SALARIES, label: t('expenseCategories.salaries') },
              { value: ALL_EXPENSE_CATEGORIES.UTILITIES, label: t('expenseCategories.utilities') },
              { value: ALL_EXPENSE_CATEGORIES.INSURANCE, label: t('expenseCategories.insurance') },
              { value: ALL_EXPENSE_CATEGORIES.SOFTWARE, label: t('expenseCategories.software_subscriptions') },
              { value: ALL_EXPENSE_CATEGORIES.MARKETING, label: t('expenseCategories.marketing') },
              { value: ALL_EXPENSE_CATEGORIES.MAINTENANCE, label: t('expenseCategories.maintenance') },
              { value: ALL_EXPENSE_CATEGORIES.OTHER, label: t('expenseCategories.other') },
            ]}
            helperText={t('fields.expense_category_help')}
          />
          <RemoteSelectField
            label={t('form.fields.relatedFixedCost')}
            value={selectedFixedCost}
            onChange={(value) => {
              form.setValue('related_fixed_cost_id', value === 'none' ? undefined : value)
            }}
            options={withCurrent(fixedCostOptions, expense?.related_fixed_cost_id, keptLink)}
            helperText={t('form.fields.relatedFixedCostHelp')}
            failedTitle={tRoot('fixedCosts.loadFailed')}
            onRetry={failedLists.fixedCosts}
          />
        </FormGrid>
      </FormSection>

      <ExpensePurchaseFields
        form={form}
        t={t}
        supplyOptions={withCurrent(supplyOptions, expense?.related_supply_id, expense?.supply?.name ?? keptLink)}
        onRetrySupplies={failedLists.supplies}
        canCreateAsset={!expense}
        arrivalPending={expense?.arrival_pending}
      />
    </div>
  )
}
