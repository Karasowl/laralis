import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import { categoryLabeler, type CategoryOption } from './service-row'

/** The names of the categories in the language of the person. */
export function useCategoryLabeler(categories: CategoryOption[]) {
  const t = useTranslations('services.categories')
  return useMemo(
    () => categoryLabeler(categories, (code) => (t.has(code as never) ? t(code as never) : undefined)),
    [categories, t]
  )
}
