'use client'

import * as React from 'react'
import { useTranslations } from 'next-intl'
import { Controller, useFormContext } from 'react-hook-form'
import { leaveNumberOnWheel } from '@/components/pricing/leave-number-on-wheel'
import { markupPercent, priceAfterDiscount } from '@/components/pricing/service-price'
import { useFieldError } from '@/components/pricing/use-field-error'
import { CategorySelect } from '@/components/ui/category-select'
import { InputField, TextareaField, FormGrid, FormSection } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { PROPOSED_MARKUP_PCT, PROPOSED_PRICE_STEP_CENTS } from '@/lib/calc/tarifa'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { AffixedNumber } from './AffixedNumber'
import { MissingTimeNotice } from './MissingTimeNotice'
import { RecipeChangedNotice } from './RecipeChangedNotice'
import { RecipeLines } from './RecipeLines'
import type { EditableService, ServiceDraft, ServiceFigures } from './service-draft'
import type { NamedRecipeChange } from './use-recipe-of-others'
import type { ClinicSupplies, SupplyOption } from './use-recipe-supplies'

interface ServiceFormProps {
  service?: EditableService | null
  categoryLabel: string
  families: string[]
  clinicSupplies: ClinicSupplies
  supplyOptions: SupplyOption[]
  /** What somebody else changed in the recipe while this window was open */
  recipeChanges: NamedRecipeChange[]
  onAddSeveral: () => void
  figures: ServiceFigures
  /** Undefined while it is being read, null when it cannot be known */
  costPerMinuteCents: number | null | undefined
  /** Without it the price and the markup can only be read */
  canSetPrices: boolean
  /** Without it the person can only ask for the cost of the minutes when it is missing */
  canCompleteCosts: boolean
}

/** An unknown cost is not a cost of zero */
const amount = (cents: number | null | undefined) => (cents == null ? '-' : formatCurrency(cents))
const round = (value: number, decimals: number) => String(Number(value.toFixed(decimals)))

export function ServiceForm({
  service, categoryLabel, families, clinicSupplies, supplyOptions, recipeChanges, onAddSeveral, figures, costPerMinuteCents,
  canSetPrices, canCompleteCosts,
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
  const profitCents = finalPriceCents - (baseCostCents ?? 0)
  // An empty field is a price that nobody wrote yet, not a free service
  const hasPrice = priceRules ? priceTyped.trim() !== '' : priceCents > 0

  const discountText = () => {
    const values = {
      discount: discountType === 'percentage' ? `${discountValue}%` : formatCurrency(Math.round(discountValue * 100)),
      price: formatCurrency(finalPriceCents),
    }
    const left = baseCostCents === null ? null : markupPercent(finalPriceCents, baseCostCents)
    // With a loss, the line below says how much it is
    if (left === null || left < 0) return t('final_price_after_discount', values)
    return t('final_price_after_discount_left', { ...values, percent: round(left, 1) })
  }
  const profitText = () => {
    const price = formatCurrency(finalPriceCents)
    if (profitCents < 0) return t('loss_if_charged', { price, loss: formatCurrency(-profitCents), cost: amount(baseCostCents) })
    return t(costPerMinuteCents === 0 ? 'profit_if_charged_no_time' : 'profit_if_charged', { price, profit: formatCurrency(profitCents) })
  }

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
          <div className="sm:col-span-2">
            <Label htmlFor="service-family" className="text-xs sm:text-sm font-medium">{t('familyLabel')}</Label>
            <Controller
              control={control}
              name="family_name"
              render={({ field }) => (
                <Input
                  {...field}
                  id="service-family"
                  list="service-families"
                  maxLength={100}
                  autoComplete="off"
                  aria-describedby="service-family-help"
                  className="mt-2 sm:h-12"
                />
              )}
            />
            <datalist id="service-families">
              {families.map((family) => <option key={family} value={family} />)}
            </datalist>
            <p id="service-family-help" className="mt-1 text-xs text-muted-foreground">{t('familyHint')}</p>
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
                readOnly={!canSetPrices}
                error={fieldError(fieldState.error?.message)}
              >
                {canSetPrices && (
                  <>
                    {!service && <p>{t('margin_proposed', { percent: PROPOSED_MARKUP_PCT })}</p>}
                    <p>{t('margin_pct_helper', { step: formatCurrency(PROPOSED_PRICE_STEP_CENTS) })}</p>
                  </>
                )}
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
                readOnly={!canSetPrices}
                error={fieldError(fieldState.error?.message)}
              >
                <p>{t(canSetPrices ? 'target_price_helper' : 'errors.price_permission')}</p>
                {hasDiscount && <p className="text-foreground">{discountText()}</p>}
                {hasPrice && baseCostCents !== null && (
                  <p className={cn('text-sm font-medium', profitCents < 0 ? 'text-red-700 dark:text-red-300' : 'text-foreground')}>
                    {profitText()}
                  </p>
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
        <RecipeChangedNotice changes={recipeChanges} />
        <RecipeLines options={supplyOptions} clinicSupplies={clinicSupplies} onAddSeveral={onAddSeveral} />
      </FormSection>

      <FormSection title={t('costSummary')}>
        <p className="text-sm text-muted-foreground">{t('cost_summary_note')}</p>
        <div className="grid gap-4 sm:grid-cols-3 pt-4">
          <div className="rounded-lg border bg-card dark:bg-slate-800/50 p-4 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{t('variable_cost_label')}</p>
            <p className="mt-1 text-xl font-semibold break-words">{formatCurrency(variableCostCents)}</p>
          </div>
          <div className="rounded-lg border bg-card dark:bg-slate-800/50 p-4 shadow-sm">
            <p className="text-xs uppercase tracking-wide text-muted-foreground">{t('fixed_cost_label')}</p>
            <p className="mt-1 text-xl font-semibold break-words">{amount(fixedCostCents)}</p>
            <p className="text-xs text-muted-foreground mt-1">
              {t('fixedPerMinute')}: {amount(costPerMinuteCents)} x {t('minutesCount', { count: Number(minutes) || 0 })}
            </p>
          </div>
          <div className="rounded-lg border bg-primary/10 dark:bg-primary/20 p-4 shadow-sm backdrop-blur-sm">
            <p className="text-xs uppercase tracking-wide text-blue-700 dark:text-blue-300">{t('base_cost')}</p>
            <p className="mt-1 text-2xl font-bold text-blue-700 dark:text-blue-300 break-words">{amount(baseCostCents)}</p>
          </div>
        </div>
        {costPerMinuteCents === 0 && <MissingTimeNotice canComplete={canCompleteCosts} newTab />}
        {costPerMinuteCents === null && (
          <p className="text-xs text-amber-700 dark:text-amber-400 mt-3">
            {t('cost_unknown')}
            {canSetPrices && ` ${t('cost_unknown_price')}`}
          </p>
        )}
      </FormSection>
    </div>
  )
}
