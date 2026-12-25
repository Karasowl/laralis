'use client'

import { useCallback } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { formatDay, numberLocale } from '@/lib/ai/actions/text'
import type { EntryField } from '@/lib/ai/contexts/EntityContextBuilder'
import type { EntryValue } from '@/lib/ai/entry/save'
import { formatCurrency } from '@/lib/money'
import type { LaraClinic } from '../types'

/** Shows amounts and answers the way the person reads them: pesos, dates and options in their language */
export function useValueFormat({ currency = 'MXN', locale: moneyLocale = 'es-MX' }: LaraClinic) {
  const t = useTranslations('aiAssistant.entry')
  const locale = numberLocale(useLocale())

  const money = useCallback((cents: number) => formatCurrency(cents, { currency, locale: moneyLocale }), [currency, moneyLocale])

  const format = useCallback(
    ({ name, ...field }: EntryField, { value, label }: EntryValue): string => {
      if (label) return label
      switch (field.kind) {
        case 'money':
          return money(field.unit === 'cents' ? Number(value) : Math.round(Number(value) * 100))
        case 'date':
          return formatDay(String(value), locale)
        case 'number':
          return new Intl.NumberFormat(locale).format(Number(value))
        case 'choice':
          return t(`options.${name}.${value}`)
        default:
          return String(value)
      }
    },
    [locale, money, t]
  )

  return { format, money }
}

export type ValueFormat = ReturnType<typeof useValueFormat>
