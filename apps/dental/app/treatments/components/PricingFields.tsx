'use client'

import type { FocusEvent } from 'react'
import Link from 'next/link'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { ExternalLink, Wallet } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { FormGrid, FormSection } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useStayInField } from '@/components/ui/numeric-input'
import { formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { balanceWithPrice, sumOfCopies } from '../form-money'
import { marginFromPrice, priceFromMargin, type TreatmentFormData } from '../treatment-form-values'
import { FIELD_HEIGHT } from './PickerField'
import { readNumber } from './ScheduleFields'

export interface MoneyFieldsProps {
  form: UseFormReturn<TreatmentFormData>
  errorText: (field: keyof TreatmentFormData) => string | undefined
}

interface PriceFieldsProps extends MoneyFieldsProps {
  costCents: number
  disabled: boolean
}

/**
 * What is typed takes the place of the number that was there: 650 behind the 0 of a new treatment was read
 * as 0650. The value goes as a text, or the box would keep a zero typed in front because it is the same number.
 */
export function useReplaceNumber() {
  const stayInField = useStayInField()
  return { ...stayInField, onFocus: (event: FocusEvent<HTMLInputElement>) => event.currentTarget.select() }
}

export const asText = (value: number | null | undefined) => (value === null || value === undefined ? '' : String(value))

/** The price rules and the markup follows it. Typing the markup sets the price instead */
export function PriceFields({ form, errorText, costCents, disabled }: PriceFieldsProps) {
  const t = useTranslations()
  const marginPct = useWatch({ control: form.control, name: 'margin_pct' })
  const salePrice = useWatch({ control: form.control, name: 'sale_price' })
  const quantity = useWatch({ control: form.control, name: 'quantity' })
  const serviceId = useWatch({ control: form.control, name: 'service_id' })
  const minutes = useWatch({ control: form.control, name: 'minutes' })
  // While the minutes are being typed again there is no cost for a moment, and nobody has to fix that
  const isCostMissing = Boolean(serviceId && minutes) && costCents <= 0
  // Only a new one can be several, and one that was saved keeps the cost of its day
  const isSaved = form.formState.defaultValues?.quantity === undefined
  const priceOfAll = sumOfCopies(quantity, salePrice)
  const priceHelp = priceOfAll === undefined
    ? t('treatments.sale_price_helper')
    : t('treatments.sale_price_helper_each', { count: quantity, total: formatCurrency(priceOfAll) })
  const priceError = errorText('sale_price')
  const replaceNumber = useReplaceNumber()

  const setPrice = (price: number | undefined, shouldValidate = false) => {
    if (price !== undefined) {
      form.setValue('pending_balance', balanceWithPrice(form.getValues(), price), { shouldDirty: true })
    }
    form.setValue('sale_price', price, { shouldDirty: true, shouldValidate })
  }

  const changeMargin = (typed: number | undefined) => {
    const value = typed === undefined ? undefined : Math.max(0, typed)
    form.setValue('margin_pct', value, { shouldDirty: true })
    if (value !== undefined) setPrice(priceFromMargin(costCents, value), true)
  }

  const changePrice = (value: number | undefined) => {
    setPrice(value)
    if (value !== undefined) form.setValue('margin_pct', marginFromPrice(costCents, value), { shouldDirty: true })
  }

  return (
    <FormGrid columns={2}>
      <div>
        <Label htmlFor="treatment-margin_pct" className="text-xs font-medium sm:text-sm">
          {t('treatments.fields.markup')}
        </Label>
        <div className="relative mt-1">
          <Input
            id="treatment-margin_pct"
            type="number"
            {...replaceNumber}
            // Without a cost there is nothing to earn over, and a number here would be one that nobody wrote
            value={costCents > 0 ? asText(marginPct) : ''}
            onChange={(event) => changeMargin(readNumber(event.target.value))}
            step="any"
            disabled={disabled || costCents <= 0}
            aria-describedby="treatment-margin_pct-help"
            className={cn(FIELD_HEIGHT, 'pr-8')}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
        </div>
        <div id="treatment-margin_pct-help" className="mt-1 text-xs text-muted-foreground">
          {isCostMissing ? <CostMissing isSaved={isSaved} /> : (
            <p>{costCents > 0 ? t('treatments.markupHelpCost', { cost: formatCurrency(costCents) }) : t('treatments.markupHelp')}</p>
          )}
        </div>
      </div>

      <div>
        <Label htmlFor="treatment-sale_price" className="text-xs font-medium sm:text-sm">
          {t('treatments.fields.sale_price')}
          <span className="ml-1 text-destructive">*</span>
        </Label>
        <div className="relative mt-1">
          <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
          <Input
            id="treatment-sale_price"
            type="number"
            {...replaceNumber}
            value={asText(salePrice)}
            onChange={(event) => changePrice(readNumber(event.target.value))}
            placeholder="500"
            step="any"
            disabled={disabled}
            aria-invalid={Boolean(priceError)}
            aria-describedby="treatment-sale_price-help"
            className={cn(FIELD_HEIGHT, 'pl-8', priceError && 'border-destructive')}
          />
        </div>
        {priceError
          ? <p id="treatment-sale_price-help" className="mt-1 text-sm text-destructive">{priceError}</p>
          : <p id="treatment-sale_price-help" className="mt-1 text-xs text-muted-foreground">{priceHelp}</p>}
      </div>
    </FormGrid>
  )
}

/** Where to write what the service costs. In another tab, because this one has what they wrote */
function CostMissing({ isSaved }: { isSaved: boolean }) {
  const t = useTranslations()

  return (
    <>
      <p>{t(isSaved ? 'treatments.savedWithoutCost' : 'treatments.serviceWithoutCost')}</p>
      <Link
        href="/services"
        target="_blank"
        className="inline-flex min-h-[44px] items-center gap-1 text-primary underline [@media(pointer:fine)]:min-h-0"
      >
        {t('treatments.openServices')}
        <ExternalLink aria-hidden className="h-3 w-3" />
      </Link>
    </>
  )
}

/** What the patient still owes of one that is done, marked by hand. Without the mark it counts as paid */
export function PendingBalanceFields({ form, errorText }: MoneyFieldsProps) {
  const t = useTranslations()
  const balance = useWatch({ control: form.control, name: 'pending_balance' })
  const quantity = useWatch({ control: form.control, name: 'quantity' })
  const isPending = balance !== undefined
  // Each copy is saved with this whole balance, and whoever types what is owed for all of them must see it before saving
  const owedForAll = sumOfCopies(quantity, balance)
  const help = owedForAll === undefined
    ? t('treatments.pendingBalance.helperText')
    : t('treatments.pendingBalance.helperTextEach', { count: quantity, total: formatCurrency(owedForAll) })
  const error = errorText('pending_balance')
  const replaceNumber = useReplaceNumber()

  const change = (value: number | null | undefined) => {
    // From here on it is the balance they typed, whatever happens to the price
    form.setValue('paid', undefined)
    form.setValue('pending_balance', value, { shouldDirty: true })
  }

  return (
    <FormSection
      title={t('treatments.pendingBalance.title')}
      description={t('treatments.pendingBalance.description')}
    >
      <Label htmlFor="has-pending-balance" className="flex min-h-[44px] w-fit cursor-pointer items-center gap-3 text-sm font-medium">
        <Checkbox
          id="has-pending-balance"
          checked={isPending}
          onCheckedChange={(checked) => change(checked ? null : undefined)}
        />
        {t('treatments.pendingBalance.hasPending')}
      </Label>

      {isPending && (
        <div className="flex items-start gap-2 rounded-lg border border-amber-200 bg-amber-50 p-3 dark:border-amber-700 dark:bg-amber-900/20 sm:ml-7">
          <Wallet className="mt-1 h-4 w-4 flex-shrink-0 text-amber-600 dark:text-amber-400" />
          <div className="min-w-0 flex-1">
            <Label htmlFor="treatment-pending_balance" className="mb-1 block text-sm font-medium text-amber-800 dark:text-amber-200">
              {t('treatments.pendingBalance.amount')}
            </Label>
            <div className="relative">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
              <Input
                id="treatment-pending_balance"
                type="number"
                {...replaceNumber}
                value={asText(balance)}
                onChange={(event) => change(readNumber(event.target.value) ?? null)}
                placeholder="0.00"
                step="any"
                autoFocus={balance === null}
                aria-invalid={Boolean(error)}
                aria-describedby="treatment-pending_balance-help"
                className={cn(FIELD_HEIGHT, 'pl-7', error && 'border-destructive')}
              />
            </div>
            <p
              id="treatment-pending_balance-help"
              className={cn('mt-1', error ? 'text-sm text-destructive' : 'text-xs text-amber-700 dark:text-amber-300')}
            >
              {error || help}
            </p>
          </div>
        </div>
      )}
    </FormSection>
  )
}
