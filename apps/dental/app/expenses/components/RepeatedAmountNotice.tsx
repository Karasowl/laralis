'use client'

import { useLocale, useTranslations } from 'next-intl'
import { formatDate } from '@/lib/format'
import { pesosToCents } from '@/lib/money'
import type { ExpenseWithRelations } from '@/lib/types/expenses'

interface RepeatedAmountNoticeProps {
  expense: ExpenseWithRelations
  /** What is typed so far, in pesos */
  amount: number | string
}

/** A recurring expense is also its first payment, so the rent that goes up in December corrects the one of October. */
export function RepeatedAmountNotice({ expense, amount }: RepeatedAmountNoticeProps) {
  const t = useTranslations('expenses')
  const locale = useLocale() === 'en' ? 'en' : 'es'
  const typed = Number(amount)

  if (!(typed > 0) || pesosToCents(typed) === expense.amount_cents) return null
  return (
    <p role="status" className="mt-1 text-xs text-amber-700 dark:text-amber-400">
      {t('form.fields.repeatedAmountNotice', { date: formatDate(expense.expense_date, locale) })}
    </p>
  )
}
