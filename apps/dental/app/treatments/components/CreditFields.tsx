'use client'

import { useTranslations } from 'next-intl'
import { DollarSign } from 'lucide-react'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { formatCurrency } from '@/lib/money'
import { useReplaceNumber } from './PricingFields'

interface CreditFieldsProps {
  availableCents: number
  /** How much of it is used, as it is typed. Nothing while they do not use it */
  amount: string | undefined
  onUse: (isUsed: boolean) => void
  onAmountChange: (amount: string) => void
  problem?: string | false
}

/** Pays with what the patient has in favor, all of it or a part */
export function CreditFields({ availableCents, amount, onUse, onAmountChange, problem }: CreditFieldsProps) {
  const t = useTranslations('treatments.payment')
  const replaceNumber = useReplaceNumber()

  return (
    <div className="rounded-lg border px-3 py-1">
      <Label htmlFor="use-credit" className="flex min-h-[44px] w-fit cursor-pointer items-center gap-3 text-sm font-medium">
        <Checkbox id="use-credit" checked={amount !== undefined} onCheckedChange={(checked) => onUse(checked === true)} />
        {t('useCredit', { amount: formatCurrency(availableCents) })}
      </Label>

      {amount !== undefined && (
        <div className="grid gap-2 pb-3">
          <Label htmlFor="credit-amount">{t('creditAmount')}</Label>
          <div className="relative">
            <DollarSign className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
            <Input
              id="credit-amount"
              type="number"
              inputMode="decimal"
              step="0.01"
              {...replaceNumber}
              value={amount}
              onChange={(event) => onAmountChange(event.target.value)}
              className="pl-9 selection:text-foreground"
              placeholder={t('amountPlaceholder')}
              aria-invalid={Boolean(problem)}
              aria-describedby="credit-amount-error"
            />
          </div>
          <p id="credit-amount-error" aria-live="polite" className="text-sm text-destructive empty:hidden">
            {problem}
          </p>
        </div>
      )}
    </div>
  )
}
