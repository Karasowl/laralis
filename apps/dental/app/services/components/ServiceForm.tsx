'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { Controller, useFormContext } from 'react-hook-form'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { priceAfterDiscount } from '@/components/pricing/service-price'
import { useFieldError } from '@/components/pricing/use-field-error'
import { CategorySelect } from '@/components/ui/category-select'
import { InputField, TextareaField, FormGrid, FormSection } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { formatCurrency } from '@/lib/money'
import { RecipeLines } from './RecipeLines'
import type { EditableService, ServiceDraft, ServiceFigures } from './service-draft'
import type { ClinicSupplies, SupplyOption } from './use-recipe-supplies'

interface ServiceFormProps {
  service?: EditableService | null
  categoryLabel: string
  clinicSupplies: ClinicSupplies
  supplyOptions: SupplyOption[]
  onAddSeveral: () => void
  figures: ServiceFigures
  /** Undefined while it is being read, null when it cannot be known */
  costPerMinuteCents: number | null | undefined
}

interface AffixedNumberProps {
  id: string
  label: string
  affix: '$' | '%'
  value: string
  onChange: (value: string) => void
  inputRef: React.Ref<HTMLInputElement>
  error?: string
  children: React.ReactNode
}

function AffixedNumber({ id, label, affix, value, onChange, inputRef, error, children }: AffixedNumberProps) {
  return (
    <div>
      <Label htmlFor={id} className="text-sm font-medium mb-2 block">{label}</Label>
      <div className="relative">
        <Input
          ref={inputRef}
          id={id}
          type="number"
          inputMode="decimal"
          step="any"
          value={value}
          onChange={(event) => onChange(event.target.value)}
          onFocus={(event) => event.target.select()}
          aria-invalid={Boolean(error)}
          aria-describedby={`${id}-help`}
          className={cn('h-11', affix === '$' ? 'pl-8' : 'pr-8', error && 'border-destructive')}
        />
        <span aria-hidden className={cn('absolute top-3 text-sm text-muted-foreground', affix === '$' ? 'left-3' : 'right-3')}>{affix}</span>
      </div>
      <div id={`${id}-help`} className="mt-1 space-y-1 text-xs text-muted-foreground">
        {error ? <p className="text-sm text-destructive">{error}</p> : children}
      </div>
    </div>
  )
}

/** An unknown cost is not a cost of zero */
const amount = (cents: number | null | undefined) => (cents == null ? '-' : formatCurrency(cents))
const round = (value: number, decimals: number) => String(Number(value.toFixed(decimals)))

export function ServiceForm({
  service, categoryLabel, clinicSupplies, supplyOptions, onAddSeveral, figures, costPerMinuteCents,
}: ServiceFormProps) {
  const t = useTranslations('services')
  const fieldError = useFieldError()
  const { control, clearErrors, setValue, watch, formState } = useFormContext<ServiceDraft>()
  const [minutes, marginTyped, priceTyped, priceRules] = watch(['est_minutes', 'margin_pct', 'price', 'priceRules'])
  const { fixedCostCents, variableCostCents, baseCostCents, priceCents, markup } = figures

  const typeFigure = (field: 'price' | 'margin_pct', value: string) => {
    clearErrors(['price', 'margin_pct'])
    setValue('priceRules', field === 'price')
    setValue(field, value, { shouldDirty: true, shouldValidate: formState.isSubmitted })
  }

  const discountType = service?.discount_type ?? 'none'
  const discountValue = Number(service?.discount_value ?? 0)
  const hasDiscount = discountType !== 'none' && discountValue > 0
  const finalPriceCents = priceAfterDiscount(priceCents, discountType, discountValue)

  return (
    <div className="space-y-6" onWheel={leaveNumberOnWheel}>
      <FormSection title={t('basic_information')}>
        <FormGrid columns={2}>
          <Controller
            control={control}
            name="name"
            render={({ field, fieldState }) => (
              <InputField
                label={t('fields.name')}
                placeholder={t('namePlaceholder')}
                value={field.value}
                onChange={field.onChange}
                inputRef={field.ref}
                error={fieldError(fieldState.error?.message)}
                required
              />
            )}
          />
          {/* The dialog that creates a category sends its own form. Without this stop, React would send this one too. */}
          <div role="group" aria-label={t('fields.category')} onSubmit={(event) => event.stopPropagation()}>
            <span className="text-xs sm:text-sm font-medium">{t('fields.category')}</span>
            <Controller
              control={control}
              name="category"
              render={({ field }) => (
                <CategorySelect
                  type="services"
                  value={categoryLabel}
                  onValueChange={field.onChange}
                  placeholder={categoryLabel || t('select_category')}
                  // A long name takes more lines instead of leaving the field or being cut
                  className="mt-2 h-auto min-h-11 sm:h-auto sm:min-h-12 py-2 text-left [overflow-wrap:anywhere] [&>span]:whitespace-normal"
                />
              )}
            />
          </div>
          <Controller
            control={control}
            name="est_minutes"
            render={({ field, fieldState }) => (
              <InputField
                type="number"
                label={t('fields.duration')}
                placeholder={t('durationPlaceholder')}
                value={field.value}
                onChange={field.onChange}
                inputRef={field.ref}
                step="any"
                helperText={t('duration_helper')}
                error={fieldError(fieldState.error?.message)}
                required
              />
            )}
          />
          <div>
            <Label htmlFor="service-base-cost" className="text-xs sm:text-sm font-medium">{t('fields.base_price_auto')}</Label>
            <Input
              id="service-base-cost"
              value={amount(baseCostCents)}
              readOnly
              aria-describedby="service-base-cost-help"
              className="mt-2 h-10 sm:h-12 bg-muted text-muted-foreground"
            />
            <p id="service-base-cost-help" className="text-xs text-muted-foreground mt-1">{t('auto_base_price_hint')}</p>
          </div>
          <Controller
            control={control}
            name="margin_pct"
            render={({ field, fieldState }) => (
              <AffixedNumber
                id="service-markup"
                label={t('fields.margin_pct')}
                affix="%"
                value={priceRules ? (markup === null ? '' : round(markup, 1)) : marginTyped}
                onChange={(value) => typeFigure('margin_pct', value)}
                inputRef={field.ref}
                error={fieldError(fieldState.error?.message)}
              >
                <p>{t('margin_pct_helper')}</p>
              </AffixedNumber>
            )}
          />
          <Controller
            control={control}
            name="price"
            render={({ field, fieldState }) => (
              <AffixedNumber
                id="service-price"
                label={hasDiscount ? t('price_before_discount') : t('target_price')}
                affix="$"
                value={priceRules ? priceTyped : priceCents > 0 ? (priceCents / 100).toFixed(2) : ''}
                onChange={(value) => typeFigure('price', value)}
                inputRef={field.ref}
                error={fieldError(fieldState.error?.message)}
              >
                <p>{t('target_price_helper')}</p>
                {hasDiscount && (
                  <p className="text-foreground">
                    {t('final_price_after_discount', {
                      discount: discountType === 'percentage' ? `${discountValue}%` : formatCurrency(Math.round(discountValue * 100)),
                      price: formatCurrency(finalPriceCents),
                    })}
                  </p>
                )}
                {baseCostCents !== null && finalPriceCents < baseCostCents && (
                  <p className="text-red-700 dark:text-red-300">{t('margin_warning')}</p>
                )}
              </AffixedNumber>
            )}
          />
        </FormGrid>
        <Controller
          control={control}
          name="description"
          render={({ field, fieldState }) => (
            <TextareaField
              id="service-description"
              label={t('fields.description')}
              value={field.value}
              onChange={field.onChange}
              placeholder={t('description_placeholder')}
              error={fieldError(fieldState.error?.message)}
              rows={3}
            />
          )}
        />
      </FormSection>

      <FormSection title={t('supplies_section')} description={t('supplies_section_hint')}>
        <RecipeLines options={supplyOptions} clinicSupplies={clinicSupplies} onAddSeveral={onAddSeveral} />
      </FormSection>

      <FormSection title={t('costSummary')}>
        <p className="text-sm text-muted-foreground">{t('cost_summary_note')}</p>
        <div className="grid gap-4 sm:grid-cols-3 pt-4">
          <div className="rounded-lg border bg-card dark:bg-slate-800/50 p-4 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{t('variableCost')}</p>
            <p className="mt-1 text-xl font-semibold break-words">{formatCurrency(variableCostCents)}</p>
          </div>
          <div className="rounded-lg border bg-card dark:bg-slate-800/50 p-4 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{t('fixedCostTreatment')}</p>
            <p className="mt-1 text-xl font-semibold break-words">{amount(fixedCostCents)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {t('fixedPerMinute')}: {amount(costPerMinuteCents)} x {Number(minutes) || 0} min
            </p>
          </div>
          <div className="rounded-lg border bg-primary/10 dark:bg-primary/20 p-4 shadow-sm backdrop-blur-sm">
            <p className="text-xs uppercase tracking-wide text-blue-700 dark:text-blue-300">{t('baseCost')}</p>
            <p className="mt-1 text-2xl font-bold text-blue-700 dark:text-blue-300 break-words">{amount(baseCostCents)}</p>
          </div>
        </div>
        {(costPerMinuteCents === 0 || costPerMinuteCents === null) && (
          <p className="text-xs text-amber-700 dark:text-amber-400 mt-3">
            {t(costPerMinuteCents === null ? 'cost_unknown' : 'time_settings_warning')}
          </p>
        )}
      </FormSection>
    </div>
  )
}
