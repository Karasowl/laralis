'use client'

import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { LoadFailedLine } from '@/components/pricing/LoadFailedLine'
import { detectPreset, SmartFilters, type FilterConfig, type FilterValues } from '@/components/ui/smart-filters'
import { pesosToCents } from '@/lib/money'
import { type ExpenseFilters } from '@/lib/types/expenses'

interface Option {
  value: string
  label: string
}

interface ExpenseSmartFiltersProps {
  filters: ExpenseFilters
  setFilters: (updates: Partial<ExpenseFilters>) => void
  categoryOptions: Option[]
  /** The subcategories of a category, or all of them without one */
  subcategoriesOf: (category?: string) => Option[]
  /** The categories could not be read, so the filter has none. This asks for them again */
  onRetryCategories?: () => void
}

const NO_AMOUNT = { from: '', to: '' }
const TYPING_PAUSE_MS = 400

const typedCents = (pesos: string) => (pesos === '' ? undefined : pesosToCents(Number(pesos)))

export function ExpenseSmartFilters({
  filters,
  setFilters,
  categoryOptions,
  subcategoriesOf,
  onRetryCategories,
}: ExpenseSmartFiltersProps) {
  const t = useTranslations('expenses')
  const tServices = useTranslations('services')
  const { start_date, end_date, min_amount, max_amount } = filters
  // Exactly what the person types, in pesos. It becomes a filter when they stop typing.
  const [amount, setAmount] = useState(NO_AMOUNT)

  useEffect(() => {
    if (min_amount === undefined && max_amount === undefined) setAmount(NO_AMOUNT)
  }, [min_amount, max_amount])

  useEffect(() => {
    const typed = { min_amount: typedCents(amount.from), max_amount: typedCents(amount.to) }
    if (typed.min_amount === min_amount && typed.max_amount === max_amount) return
    const pause = setTimeout(() => setFilters(typed), TYPING_PAUSE_MS)
    return () => clearTimeout(pause)
  }, [amount, min_amount, max_amount, setFilters])

  const filterConfigs: FilterConfig[] = useMemo(() => [
    { key: 'date_range', type: 'date-range', label: t('filters.dateRange') },
    {
      key: 'category',
      type: 'select',
      label: t('filters.category'),
      options: categoryOptions.filter((option) => option.value !== 'all'),
    },
    {
      key: 'subcategory',
      type: 'select',
      label: t('filters.subcategory'),
      options: subcategoriesOf(filters.category).filter((option) => option.value !== 'all'),
    },
    // The amount is already in pesos, and the filter writes the $ sign only when it has a multiplier
    { key: 'amount', type: 'number-range', label: t('filters.amount'), multiplier: 1 },
    {
      key: 'is_recurring',
      type: 'select',
      label: t('filters.recurring'),
      options: [
        { value: 'true', label: t('filters.yes') },
        { value: 'false', label: t('filters.no') },
      ],
    },
  ], [t, categoryOptions, subcategoriesOf, filters.category])

  // The calendar forgets the days being chosen when it receives another object
  const dateRange = useMemo(() => ({ from: start_date || '', to: end_date || '' }), [start_date, end_date])
  const filterValues: FilterValues = {
    date_range: dateRange,
    category: filters.category || '',
    subcategory: filters.subcategory || '',
    amount,
    is_recurring: typeof filters.is_recurring === 'boolean' ? String(filters.is_recurring) : '',
  }

  const handleChange = (values: FilterValues) => {
    setAmount(values.amount ?? NO_AMOUNT)

    // "All time" ends today, which would leave out what is already registered for next days
    const range = values.date_range ?? { from: '', to: '' }
    const everyDate = detectPreset(range) === 'allTime'
    // Nothing would match a subcategory of another category
    const fits = subcategoriesOf(values.category).some((option) => option.value === values.subcategory)
    setFilters({
      start_date: everyDate ? undefined : range.from || undefined,
      end_date: everyDate ? undefined : range.to || undefined,
      category: values.category || undefined,
      subcategory: fits ? values.subcategory : undefined,
      is_recurring: values.is_recurring ? values.is_recurring === 'true' : undefined,
    })
  }

  return (
    <div className="mb-4 space-y-2">
      <SmartFilters filters={filterConfigs} values={filterValues} onChange={handleChange} />
      {onRetryCategories && <LoadFailedLine title={tServices('categories_error')} onRetry={onRetryCategories} />}
    </div>
  )
}
