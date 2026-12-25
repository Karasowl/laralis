import type { FilterConfig, FilterValues } from '@/components/ui/smart-filters'

/**
 * The filters without the choices that are no longer in their list. A category that was renamed or deleted
 * while the list was filtered by it would leave the list empty, as if everything had been erased.
 */
export function withExistingOptions(values: FilterValues, filters: FilterConfig[]): FilterValues {
  const existing = { ...values }
  for (const { key, type, options } of filters) {
    if (type !== 'multi-select' || !Array.isArray(values[key])) continue
    existing[key] = values[key].filter((chosen: string) => options?.some((option) => option.value === chosen))
  }
  return existing
}
