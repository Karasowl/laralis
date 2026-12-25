'use client'

import { useTranslations } from 'next-intl'
import { Controller, type UseFormReturn } from 'react-hook-form'
import { FormGrid, FormSection, InputField } from '@/components/ui/form-field'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { useFieldError } from '@/components/pricing/use-field-error'
import { isVariablePurchase, type ExpenseFormData } from '@/lib/types/expenses'
import { RemoteSelectField } from './RemoteSelectField'

interface ExpensePurchaseFieldsProps {
  form: UseFormReturn<ExpenseFormData>
  t: (key: string) => string
  supplyOptions: Array<{ value: string; label: string }>
  /** Only when the supplies could not be read */
  onRetrySupplies?: () => void
  /** The asset is only created together with the expense, an edit does not touch it */
  canCreateAsset: boolean
  /** The boxes of this expense enter the stock when somebody says that they arrived */
  arrivalPending?: boolean
}

/** What the purchase changes in the rest of the clinic: the stock of a supply or a new asset */
export function ExpensePurchaseFields({
  form, t, supplyOptions, onRetrySupplies, canCreateAsset, arrivalPending,
}: ExpensePurchaseFieldsProps) {
  const tRoot = useTranslations()
  const fieldError = useFieldError()
  const selectedSupply = form.watch('related_supply_id') || 'none'
  const repeatedHelp = form.watch('is_recurring') ? 'quantityHelpRepeated' : 'quantityHelp'

  return (
    <>
      <FormSection title={t('form.sections.inventory')}>
        <FormGrid columns={2}>
          <RemoteSelectField
            label={t('form.fields.relatedSupply')}
            value={selectedSupply}
            onChange={(value) => {
              form.setValue('related_supply_id', value === 'none' ? undefined : value)
              form.setValue('is_variable', isVariablePurchase(form.getValues()))
              if (value === 'none') {
                // With undefined the field would show again the number it had when it opened
                form.setValue('quantity', '' as never)
                form.clearErrors('quantity')
              }
            }}
            options={supplyOptions}
            failedTitle={tRoot('supplies.loadFailed')}
            onRetry={onRetrySupplies}
          />
          <Controller
            control={form.control}
            name="quantity"
            render={({ field, fieldState }) => (
              <InputField
                ref={field.ref}
                type="number"
                label={t('form.fields.quantity')}
                value={field.value ?? ''}
                onChange={field.onChange}
                step="any"
                disabled={selectedSupply === 'none'}
                required={selectedSupply !== 'none'}
                helperText={t(`form.fields.${arrivalPending ? 'quantityHelpArrival' : repeatedHelp}`)}
                error={fieldError(fieldState.error?.message)}
              />
            )}
          />
        </FormGrid>
      </FormSection>

      {canCreateAsset && (
        <FormSection title={t('form.sections.asset')}>
          <Controller
            control={form.control}
            name="create_asset"
            render={({ field }) => (
              <div className="flex min-h-11 items-center gap-2">
                <Checkbox
                  id="expense-create-asset"
                  checked={field.value}
                  onCheckedChange={(checked) => field.onChange(Boolean(checked))}
                />
                <Label htmlFor="expense-create-asset" className="flex min-h-11 flex-1 items-center text-sm">
                  {t('form.fields.createAsset')}
                </Label>
              </div>
            )}
          />

          {form.watch('create_asset') && (
            <FormGrid columns={2}>
              <Controller
                control={form.control}
                name="asset_name"
                render={({ field, fieldState }) => (
                  <InputField
                    ref={field.ref}
                    label={t('form.fields.assetName')}
                    value={field.value || ''}
                    onChange={field.onChange}
                    error={fieldError(fieldState.error?.message)}
                    required
                  />
                )}
              />
              <Controller
                control={form.control}
                name="asset_useful_life_years"
                render={({ field, fieldState }) => (
                  <InputField
                    ref={field.ref}
                    type="number"
                    label={t('form.fields.assetLife')}
                    value={field.value ?? ''}
                    onChange={field.onChange}
                    step="any"
                    error={fieldError(fieldState.error?.message)}
                    required
                  />
                )}
              />
            </FormGrid>
          )}
        </FormSection>
      )}
    </>
  )
}
