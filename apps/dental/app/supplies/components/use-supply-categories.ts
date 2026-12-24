import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { useCategories } from '@/hooks/use-categories'
import { categoryLabel, categoryOptions, defaultCategory, rowLabel } from './supply-categories'

/** The categories of the supplies, with the names that the person reads. */
export function useSupplyCategories() {
  const t = useTranslations('supplies.categories')
  const {
    categories: rows, loading, error, refresh, createCategory, updateCategory, deleteCategory,
  } = useCategories('supplies')

  const names = useMemo(() => {
    const translate = (key: string) => (t.has(key as never) ? t(key as never) : undefined)
    return {
      shownRows: rows.map((row) => ({ ...row, display_name: rowLabel(row, translate) })),
      nameOf: (stored: string) => categoryLabel(stored, rows, translate),
      optionsFor: (stored: string) => categoryOptions(stored, rows, translate),
      usual: defaultCategory(rows),
    }
  }, [rows, t])

  // They could not be read, so an empty list does not mean that there are none
  const failed = !loading && Boolean(error) && rows.length === 0

  return { rows, ...names, failed, retry: refresh, createCategory, updateCategory, deleteCategory }
}

export type SupplyCategories = ReturnType<typeof useSupplyCategories>
