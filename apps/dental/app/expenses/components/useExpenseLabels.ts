'use client'

import { useCallback, useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { EXPENSE_CATEGORIES, EXPENSE_SUBCATEGORIES } from '@/lib/types/expenses'

/** Names of the categories in the language of the person. The ones that the clinic created stay as written. */
export function useExpenseLabels() {
  const t = useTranslations('expenses')

  const [categories, subcategories] = useMemo(() => {
    const lookup = (names: Record<string, string>, group: string) =>
      new Map(Object.entries(names).map(([key, value]) => [value.toLowerCase(), t(`${group}.${key.toLowerCase()}`)]))
    return [lookup(EXPENSE_CATEGORIES, 'categories'), lookup(EXPENSE_SUBCATEGORIES, 'subcategories')]
  }, [t])

  const getCategoryLabel = useCallback(
    (value?: string | null) => (value ? categories.get(value.toLowerCase()) || value : t('categories.unknown')),
    [categories, t]
  )
  const getSubcategoryLabel = useCallback(
    (value?: string | null) => (value ? subcategories.get(value.toLowerCase()) || value : t('subcategories.unknown')),
    [subcategories, t]
  )

  return { getCategoryLabel, getSubcategoryLabel }
}
