'use client'

import { useRef } from 'react'
import { useWatch, type UseFormReturn } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { Wallet } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { FormGrid, FormSection } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { cn } from '@/lib/utils'
import { marginFromPrice, moveBalance, priceFromMargin, type TreatmentFormData } from '../treatment-form-values'
import { FIELD_HEIGHT } from './PickerField'
import { readNumber } from './ScheduleFields'

interface MoneyFieldsProps {
  form: UseFormReturn<TreatmentFormData>
  errorText: (field: keyof TreatmentFormData) => string | undefined
}

interface PriceFieldsProps extends MoneyFieldsProps {
  costCents: number
  /** It was saved before, so part of it may be paid */
  isSaved: boolean
}

/** The price rules and the markup follows it. Typing the markup sets the price instead */
export function PriceFields({ form, errorText, costCents, isSaved }: PriceFieldsProps) {
  const t = useTranslations()
  const marginPct = useWatch({ control: form.control, name: 'margin_pct' })
  const salePrice = useWatch({ control: form.control, name: 'sale_price' })
  const priceError = errorText('sale_price')

  const changeMargin = (typed: number | undefined) => {
    const value = typed === undefined ? undefined : Math.max(0, typed)
    form.setValue('margin_pct', value, { shouldDirty: true })
    if (value === undefined) return
    form.setValue('sale_price', priceFromMargin(costCents, value), { shouldDirty: true, shouldValidate: true })
  }

  const changePrice = (value: number | undefined) => {
    form.setValue('sale_price', value, { shouldDirty: true, shouldValidate: Boolean(priceError) })
    if (value === undefined) return
    form.setValue('margin_pct', marginFromPrice(costCents, value), { shouldDirty: true })
  }

  // On leaving the field and not on every key, because 1200 goes through 1, 12 and 120
  const priceBefore = useRef<number>()
  const followPrice = {
    onFocus: () => {
      priceBefore.current = form.getValues('sale_price') ?? priceBefore.current
    },
    onBlur: () => {
      const { sale_price: price, pending_balance: balance } = form.getValues()
      const before = priceBefore.current
      if (!isSaved || !balance || price === undefined || before === undefined || price === before) return
      form.setValue('pending_balance', moveBalance(balance, before, price), { shouldDirty: true, shouldValidate: true })
      priceBefore.current = price
    },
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
            value={marginPct ?? ''}
            onChange={(event) => changeMargin(readNumber(event.target.value))}
            {...followPrice}
            placeholder="60"
            step="any"
            // Without a cost there is nothing to add a markup to
            disabled={costCents <= 0}
            aria-describedby="treatment-margin_pct-help"
            className={cn(FIELD_HEIGHT, 'pr-8')}
          />
          <span className="absolute right-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">%</span>
        </div>
        <p id="treatment-margin_pct-help" className="mt-1 text-xs text-muted-foreground">{t('treatments.markupHelp')}</p>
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
            value={salePrice ?? ''}
            onChange={(event) => changePrice(readNumber(event.target.value))}
            {...followPrice}
            placeholder="500"
            step="any"
            aria-invalid={Boolean(priceError)}
            aria-describedby="treatment-sale_price-help"
            className={cn(FIELD_HEIGHT, 'pl-8', priceError && 'border-destructive')}
          />
        </div>
        {priceError
          ? <p id="treatment-sale_price-help" className="mt-1 text-sm text-destructive">{priceError}</p>
          : <p id="treatment-sale_price-help" className="mt-1 text-xs text-muted-foreground">{t('treatments.sale_price_helper')}</p>}
      </div>
    </FormGrid>
  )
}

/** What the patient still owes, marked by hand. Without the mark the treatment counts as paid */
export function PendingBalanceFields({ form, errorText }: MoneyFieldsProps) {
  const t = useTranslations()
  const balance = useWatch({ control: form.control, name: 'pending_balance' })
  const isPending = balance !== undefined
  const error = errorText('pending_balance')

  const change = (value: number | null | undefined) =>
    form.setValue('pending_balance', value, { shouldDirty: true, shouldValidate: Boolean(error) })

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
                value={balance ?? ''}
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
              {error || t('treatments.pendingBalance.helperText')}
            </p>
          </div>
        </div>
      )}
    </FormSection>
  )
}
