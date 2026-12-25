'use client'

import { useMemo, useCallback } from 'react'
import { useLocale, useTranslations } from 'next-intl'
import { categoryNamer } from '@/app/fixed-costs/category-breakdown'
import { useAccess } from '@/components/pricing/use-access'
import { useApi } from '@/hooks/use-api'
import { useCategories } from '@/hooks/use-categories'
import type { Campaign } from '@/hooks/use-campaigns'
import { type ExpenseFormData, EXPENSE_CATEGORIES, type ExpenseWithRelations } from '@/lib/types/expenses'
import { getCategoryDisplayName } from '@/lib/format'
import { getLocalDateISO } from '@/lib/utils'
import { useExpenseLabels } from './useExpenseLabels'

interface Option {
  value: string
  label: string
}

/** The lists of the form that could not be read, each one with the way to ask for it again */
export type FailedLists = Partial<Record<'campaigns' | 'categories' | 'fixedCosts' | 'supplies', () => void>>

// Without rows and with an error. When only the last reading failed, the ones from before still count
const isUnread = (list: { loading: boolean; error: unknown }, rows: unknown[] = []) =>
  !list.loading && Boolean(list.error) && rows.length === 0

// The daily job writes this mark in the notes. The form says it with its own text.
const GENERATED_MARK = '[Auto-generated from recurring expense]'

export function getDefaultFormValues(): ExpenseFormData {
  const today = getLocalDateISO()
  return {
    expense_date: today,
    category: EXPENSE_CATEGORIES.OTROS,
    subcategory: '',
    description: '',
    notes: '',
    amount_pesos: '' as unknown as number, // Empty until the person types it
    vendor: '',
    invoice_number: '',
    is_recurring: false,
    is_variable: false,
    expense_category: 'other',
    campaign_id: undefined,
    campaign_shares: undefined,
    quantity: undefined,
    related_supply_id: undefined,
    create_asset: false,
    asset_name: '',
    asset_useful_life_years: undefined,
    category_id: undefined,
    recurrence_interval: undefined,
    recurrence_day: undefined,
    related_fixed_cost_id: undefined,
  }
}

export function mapExpenseToFormValues(expense?: ExpenseWithRelations | null): ExpenseFormData {
  if (!expense) {
    return getDefaultFormValues()
  }

  return {
    expense_date: expense.expense_date?.slice(0, 10) || getLocalDateISO(),
    category: expense.category || EXPENSE_CATEGORIES.OTROS,
    subcategory: expense.subcategory || '',
    description: expense.description || '',
    notes: (expense.notes || '').replace(GENERATED_MARK, '').trim(),
    amount_pesos: (expense.amount_cents || 0) / 100,
    vendor: expense.vendor || '',
    invoice_number: expense.invoice_number || '',
    is_recurring: Boolean(expense.is_recurring),
    is_variable: Boolean(expense.is_variable),
    expense_category: expense.expense_category || '',
    campaign_id: expense.campaign_id || undefined,
    campaign_shares: undefined, // The parts stay as they are until the person chooses another thing
    quantity: expense.quantity ?? undefined,
    related_supply_id: expense.related_supply_id || undefined,
    create_asset: false,
    asset_name: '',
    asset_useful_life_years: undefined,
    category_id: expense.category_id || undefined,
    recurrence_interval: expense.is_recurring
      ? (expense.recurrence_interval ?? 'monthly')
      : undefined,
    recurrence_day: expense.is_recurring && (expense.recurrence_interval ?? 'monthly') === 'monthly'
      ? (expense.recurrence_day ?? Math.min(Number(expense.expense_date?.slice(8, 10)) || 1, 31))
      : undefined,
    related_fixed_cost_id: expense.related_fixed_cost_id || undefined,
  }
}

/** To know what changed. The form fills in what an old expense does not have, and saving stores what it shows */
export const storedFormValues = (expense?: ExpenseWithRelations | null) => ({
  ...mapExpenseToFormValues(expense),
  expense_date: expense?.expense_date?.slice(0, 10),
  category: expense?.category,
  recurrence_interval: expense?.recurrence_interval ?? undefined,
  recurrence_day: expense?.recurrence_day ?? undefined,
})

interface UseExpenseOptionsProps {
  clinicId: string | null | undefined
}

export function useExpenseOptions({ clinicId }: UseExpenseOptionsProps) {
  const t = useTranslations('expenses')
  const tRoot = useTranslations()
  const locale = useLocale()
  const { allowed } = useAccess()
  const { getCategoryLabel, getSubcategoryLabel } = useExpenseLabels()

  const categoriesApi = useCategories('expenses')
  const expenseCategories = categoriesApi.categories
  const { categories: fixedCostCategories } = useCategories('fixed_costs')
  const campaignsEndpoint = clinicId && allowed('campaigns.view') ? `/api/marketing/campaigns?active=true&clinicId=${clinicId}` : null
  const campaignsApi = useApi<{ data: Campaign[] }>(campaignsEndpoint, { autoFetch: true })
  const fixedCostsEndpoint = clinicId && allowed('fixed_costs.view') ? `/api/fixed-costs?clinicId=${clinicId}` : null
  const fixedCostsApi = useApi<{ data: Array<{ id: string; concept: string; category: string }> }>(
    fixedCostsEndpoint,
    { autoFetch: true }
  )

  const suppliesEndpoint = clinicId && allowed('supplies.view') ? `/api/supplies?clinicId=${clinicId}` : null
  const suppliesApi = useApi<{ data: Array<{ id: string; name: string; category?: string }> }>(
    suppliesEndpoint,
    // Use literal `true`. Dynamic `Boolean(clinicId)` causes the
    // useEffect's deps to start at `false` and the auto-fetch never
    // re-fires when clinicId resolves later (same v0.3.5 cascade that
    // broke useCampaignROI). useApi already short-circuits on null endpoint.
    { autoFetch: true }
  )

  // Calculate parent categories (for dropdowns)
  const parentCategories = useMemo(
    () => (expenseCategories || []).filter((c: Record<string, unknown>) => !c.parent_id),
    [expenseCategories]
  )

  // Category options for filters and forms
  const categoryOptions: Option[] = useMemo(() => {
    const base: Option[] = [{ value: 'all', label: t('filters.categoryAll') }]
    const entries = parentCategories.map((c: Record<string, unknown>) => ({
      value: (c.display_name as string) || (c.name as string),
      label: getCategoryLabel((c.display_name as string) || (c.name as string)),
    }))
    return [...base, ...entries]
  }, [parentCategories, getCategoryLabel, t])

  // Subcategory options for filters (all subcategories)
  const subcategoryOptions: Option[] = useMemo(() => {
    const base: Option[] = [{ value: 'all', label: t('filters.subcategoryAll') }]
    const subcats = (expenseCategories || []).filter((c: Record<string, unknown>) => c.parent_id)
    const entries = subcats.map((c: Record<string, unknown>) => ({
      value: (c.display_name as string) || (c.name as string),
      label: getSubcategoryLabel((c.display_name as string) || (c.name as string)),
    }))
    return [...base, ...entries]
  }, [expenseCategories, getSubcategoryLabel, t])

  // Dynamic subcategory options based on selected category in forms
  const getSubcategoriesForCategory = useCallback(
    (categoryName: string): Option[] => {
      if (!categoryName) return []
      const selectedParent = parentCategories.find(
        (c: Record<string, unknown>) =>
          (c.display_name as string) === categoryName || (c.name as string) === categoryName
      )
      if (!selectedParent) return []
      const subcats = (expenseCategories || []).filter(
        (c: Record<string, unknown>) => c.parent_id === selectedParent.id
      )
      return subcats.map((c: Record<string, unknown>) => ({
        value: (c.display_name as string) || (c.name as string),
        label: getSubcategoryLabel((c.display_name as string) || (c.name as string)),
      }))
    },
    [parentCategories, expenseCategories, getSubcategoryLabel]
  )

  /** For the filter: every subcategory until a category is chosen */
  const subcategoriesToFilter = useCallback(
    (category?: string): Option[] => (category ? getSubcategoriesForCategory(category) : subcategoryOptions),
    [getSubcategoriesForCategory, subcategoryOptions]
  )

  const supplyOptions: Option[] = useMemo(() => {
    const data = suppliesApi.data?.data || []
    return [
      { value: 'none', label: t('form.fields.relatedSupplyNone') },
      ...data.map((item) => ({ value: item.id, label: item.name })),
    ]
  }, [suppliesApi.data, t])

  const campaignOptions: Option[] = useMemo(() => {
    return [
      { value: 'none', label: t('form.fields.noCampaign') },
      ...(campaignsApi.data?.data || []).map((campaign) => ({
        value: campaign.id,
        label: campaign.platform?.display_name
          ? `${campaign.name} (${campaign.platform.display_name})`
          : campaign.name,
      })),
    ]
  }, [campaignsApi.data, t])

  // Fixed cost options for budget linking, with the same category names as their own screen
  const fixedCostOptions: Option[] = useMemo(() => {
    const nameOf = categoryNamer(fixedCostCategories, locale, (code) => getCategoryDisplayName(code, tRoot))
    return [
      { value: 'none', label: t('form.fields.relatedFixedCostNone') },
      ...(fixedCostsApi.data?.data || []).map((cost) => ({
        value: cost.id,
        label: `${cost.concept} (${nameOf(cost.category)})`,
      })),
    ]
  }, [fixedCostsApi.data, fixedCostCategories, locale, t, tRoot])

  const failedLists: FailedLists = {
    campaigns: isUnread(campaignsApi, campaignsApi.data?.data) ? campaignsApi.get : undefined,
    categories: isUnread(categoriesApi, expenseCategories) ? categoriesApi.refresh : undefined,
    fixedCosts: isUnread(fixedCostsApi, fixedCostsApi.data?.data) ? fixedCostsApi.get : undefined,
    supplies: isUnread(suppliesApi, suppliesApi.data?.data) ? suppliesApi.get : undefined,
  }

  return {
    categoryOptions,
    subcategoriesToFilter,
    getSubcategoriesForCategory,
    supplyOptions,
    campaignOptions,
    fixedCostOptions,
    failedLists,
  }
}
