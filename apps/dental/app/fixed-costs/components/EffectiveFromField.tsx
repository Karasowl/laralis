'use client'

import { useLocale, useTranslations } from 'next-intl'
import { monthName } from '@/components/pricing/month-name'
import { SelectField } from '@/components/ui/form-field'
import { withAmountSince, type DatedCost } from '@/lib/calc/fixed-costs'
import { monthsOf } from '@/lib/calc/planned-vs-actual'
import { formatCurrency } from '@/lib/money'

const ALWAYS = 'always'
const YEARS_TO_CHOOSE = 2

/** The month itself and the ones of the two years before, from the newest to the oldest */
function monthsUntil(thisMonth: string): string[] {
  const [year, month] = thisMonth.split('-')
  return monthsOf({ from: `${Number(year) - YEARS_TO_CHOOSE}-${month}-01`, to: `${thisMonth}-01` }).reverse()
}

interface EffectiveFromFieldProps {
  /** The cost as it is stored, null for a new one */
  cost: DatedCost | null
  /** What the cost will take in a month */
  amountCents: number
  /** YYYY-MM, null for always */
  value: string | null
  thisMonth: string
  onChange: (month: string | null) => void
}

/** Since when the amount of the window applies, and what happens with the months before */
export function EffectiveFromField({ cost, amountCents, value, thisMonth, onChange }: EffectiveFromFieldProps) {
  const t = useTranslations('fixedCosts.effectiveFrom')
  const locale = useLocale()
  const months = monthsUntil(thisMonth)
  if (value && !months.includes(value)) months.push(value)

  const before = cost && withAmountSince(cost, amountCents, value).previous_amounts.at(-1)
  const helper = () => {
    if (value === null) return t('everyMonth')
    return before ? t('keepsBefore', { amount: formatCurrency(before.amount_cents) }) : t('nothingBefore')
  }

  return (
    <SelectField
      label={t('label')}
      value={value ?? ALWAYS}
      onChange={(month) => onChange(month === ALWAYS ? null : month)}
      options={[
        { value: ALWAYS, label: t('always') },
        ...months.map((month) => ({ value: month, label: monthName(month, locale) })),
      ]}
      helperText={helper()}
    />
  )
}
