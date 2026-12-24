'use client'

import { useWatch } from 'react-hook-form'
import { useTranslations } from 'next-intl'
import { FormGrid, FormSection } from '@/components/ui/form-field'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { centsToPesos, formatCurrency } from '@/lib/money'
import { cn } from '@/lib/utils'
import { owedCents, sumOfCopies } from '../form-money'
import { FIELD_HEIGHT } from './PickerField'
import { asText, useReplaceNumber, type MoneyFieldsProps } from './PricingFields'
import { readNumber } from './ScheduleFields'

/** What was paid in advance of one that is still ahead. The rest is owed, and here it says how much that is */
export function DepositField({ form, errorText }: MoneyFieldsProps) {
  const t = useTranslations('treatments.deposit')
  const { control } = form
  const paid = useWatch({ control, name: 'paid' })
  const salePrice = useWatch({ control, name: 'sale_price' })
  const quantity = useWatch({ control, name: 'quantity' })
  const hasPrice = Boolean(salePrice)
  const owed = owedCents({ status: 'pending', sale_price: salePrice, paid })
  const owedForAll = sumOfCopies(quantity, centsToPesos(owed))
  const error = errorText('paid')
  const replaceNumber = useReplaceNumber()

  return (
    <FormSection title={t('title')} description={t('description')}>
      <FormGrid columns={2}>
        <div>
          <Label htmlFor="treatment-paid" className="text-xs font-medium sm:text-sm">{t('amount')}</Label>
          <div className="relative mt-1">
            <span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span>
            <Input
              id="treatment-paid"
              type="number"
              {...replaceNumber}
              value={asText(paid)}
              onChange={(event) => form.setValue('paid', readNumber(event.target.value), { shouldDirty: true })}
              placeholder="0.00"
              step="any"
              aria-invalid={Boolean(error)}
              aria-describedby="treatment-paid-help"
              className={cn(FIELD_HEIGHT, 'pl-8', error && 'border-destructive')}
            />
          </div>
          <p
            id="treatment-paid-help"
            className={cn('mt-1', error ? 'text-sm text-destructive' : 'text-xs text-muted-foreground')}
          >
            {error || (hasPrice && (owedForAll === undefined
              ? t('owed', { amount: formatCurrency(owed) })
              : t('owedEach', { amount: formatCurrency(owed), count: quantity ?? 1, total: formatCurrency(owedForAll) })))}
          </p>
        </div>
      </FormGrid>
    </FormSection>
  )
}
