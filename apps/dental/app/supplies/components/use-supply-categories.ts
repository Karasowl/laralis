import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useCategories } from '@/hooks/use-categories'
import { categoryLabel, categoryOptions, defaultCategory, rowLabel } from './supply-categories'

/** The categories of the supplies, with the names that the person reads. */
export function useSupplyCategories() {
  const t = useTranslations('supplies.categories')
  const { categories: rows, createCategory, updateCategory, deleteCategory } = useCategories('supplies')

  const names = useMemo(() => {
    const translate = (key: string) => (t.has(key as never) ? t(key as never) : undefined)
    return {
      shownRows: rows.map((row) => ({ ...row, display_name: rowLabel(row, translate) })),
      nameOf: (stored: string) => categoryLabel(stored, rows, translate),
      optionsFor: (stored: string) => categoryOptions(stored, rows, translate),
      usual: defaultCategory(rows),
    }
  }, [rows, t])

  return { rows, ...names, createCategory, updateCategory, deleteCategory }
}

export type SupplyCategories = ReturnType<typeof useSupplyCategories>
