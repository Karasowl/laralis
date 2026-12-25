'use client'

import { useCallback, useMemo, useState } from 'react'
import { toast } from 'sonner'
import { useSWRConfig } from 'swr'
import { useTranslations } from 'next-intl'

import { matchesExpenseFilters, withSavedExpense } from '@/app/api/expenses/expense-filters'
import { useSwrApi } from '@/hooks/use-swr-api'
import { useWorkspace } from '@/contexts/workspace-context'
import { useCurrentClinic } from '@/hooks/use-current-clinic'
import type {
  ExpenseFilters,
  ExpenseWithRelations,
  ExpenseStats,
  ExpenseFormData,
  LowStockAlert,
} from '@/lib/types/expenses'

type BudgetAlertSeverity = 'high' | 'medium' | 'low'

interface BudgetAlertDetails {
  planned: number
  actual: number
  variance: number
  percentage: number
}

interface BudgetAlert {
  type: string
  message: string
  severity: BudgetAlertSeverity
  details: BudgetAlertDetails
}

interface PriceChangeAlert {
  id: string
  name: string
  category: string
  registered_price_cents: number
  last_purchase_price_cents: number
  price_change_percentage: number
}

interface ExpenseAlerts {
  low_stock: LowStockAlert[]
  low_stock_count: number
  price_changes: PriceChangeAlert[]
  price_changes_count: number
  budget_alerts: BudgetAlert[]
  summary: {
    total_alerts: number
    by_severity: {
      high: number
      medium: number
      low: number
    }
  }
}

interface UseExpensesOptions {
  clinicId?: string
  filters?: Partial<ExpenseFilters>
  /** The ones it opens with, which the person can change */
  initialFilters?: ExpenseFilters
  limit?: number
  autoLoad?: boolean
}

// Amounts of other filters, or of another clinic, must not stay on screen while the right ones arrive
const ONLY_OWN_DATA = { keepPreviousData: false }

const EXPENSE_ADDRESS = '/api/expenses'

/** Nothing answered, which is not the same as a refusal */
class NoConnection extends Error {}

/** Without an answer there is no true amount to show, so the screen has to say that it loads or that it failed */
function readState(api: { data: unknown; error: string | null; isValidating: boolean }, address: string | null) {
  const unknown = Boolean(address) && !api.data
  const failed = unknown && Boolean(api.error) && !api.isValidating
  return { loading: unknown && !failed, failed }
}

function getClientClinicId(): string | null {
  if (typeof document === 'undefined') return null

  try {
    const cookieMatch = document.cookie.match(/(?:^|; )clinicId=([^;]+)/)
    if (cookieMatch?.[1]) {
      return decodeURIComponent(cookieMatch[1])
    }

    if (typeof localStorage !== 'undefined') {
      const stored = localStorage.getItem('selectedClinicId')
      if (stored) return stored
    }
  } catch {
    // Ignore access errors for cookie/localStorage and return null fallback.
  }

  return null
}

export function useExpenses(options: UseExpensesOptions = {}) {
  const { clinicId: providedClinicId, filters: externalFilters = {}, limit, autoLoad = true } = options
  const { currentClinic: workspaceClinic } = useWorkspace()
  const { currentClinic } = useCurrentClinic()
  const t = useTranslations('expenses')
  const tSession = useTranslations('auth.errors')

  const effectiveClinicId = providedClinicId ?? workspaceClinic?.id ?? currentClinic?.id ?? getClientClinicId() ?? null
  const [filtersState, setFiltersState] = useState<ExpenseFilters>(options.initialFilters ?? {})
  const [searchTerm, setSearchTerm] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  const filters = useMemo(() => {
    const merged: ExpenseFilters = { ...filtersState, ...externalFilters }
    const clean: ExpenseFilters = {}
    for (const [key, value] of Object.entries(merged)) {
      if (value === undefined || value === null || value === '') continue
      ;(clean as Record<string, unknown>)[key] = value
    }
    return clean
  }, [externalFilters, filtersState])

  const queryString = useMemo(() => {
    const params = new URLSearchParams()
    if (filters.category) params.set('category', filters.category)
    if (filters.subcategory) params.set('subcategory', filters.subcategory)
    if (filters.vendor) params.set('vendor', filters.vendor)
    if (filters.start_date) params.set('start_date', filters.start_date)
    if (filters.end_date) params.set('end_date', filters.end_date)
    if (typeof filters.min_amount === 'number') params.set('min_amount', String(filters.min_amount))
    if (typeof filters.max_amount === 'number') params.set('max_amount', String(filters.max_amount))
    if (typeof filters.is_recurring === 'boolean') params.set('is_recurring', String(filters.is_recurring))
    if (typeof filters.auto_processed === 'boolean') params.set('auto_processed', String(filters.auto_processed))
    return params
  }, [filters])

  const listEndpoint = useMemo(() => {
    if (!effectiveClinicId) return null
    const params = new URLSearchParams(queryString)
    params.set('clinic_id', effectiveClinicId)
    return `/api/expenses?${params.toString()}`
  }, [effectiveClinicId, queryString])

  const statsEndpoint = useMemo(() => {
    if (!effectiveClinicId) return null
    const params = new URLSearchParams(queryString)
    params.set('clinic_id', effectiveClinicId)
    return `/api/expenses/stats?${params.toString()}`
  }, [effectiveClinicId, queryString])

  const alertsEndpoint = useMemo(() => {
    if (!effectiveClinicId) return null
    const params = new URLSearchParams()
    params.set('clinic_id', effectiveClinicId)
    return `/api/expenses/alerts?${params.toString()}`
  }, [effectiveClinicId])

  // Each address keeps its own answer, so a late one of a previous filter cannot replace the current one
  const listApi = useSwrApi<{ data: ExpenseWithRelations[] }>(autoLoad ? listEndpoint : null, ONLY_OWN_DATA)
  const statsApi = useSwrApi<{ data: ExpenseStats }>(autoLoad ? statsEndpoint : null, ONLY_OWN_DATA)
  const alertsApi = useSwrApi<{ data: ExpenseAlerts }>(autoLoad ? alertsEndpoint : null, ONLY_OWN_DATA)
  const { mutate: mutateCache } = useSWRConfig()

  const rawExpenses = useMemo(
    () => (Array.isArray(listApi.data?.data) ? listApi.data.data : []),
    [listApi.data]
  )

  const categories = useMemo(() => {
    const categoryNames = Array.from(new Set(rawExpenses.map((item) => item.category).filter(Boolean)))
    return categoryNames.map((name) => ({
      id: `category-${String(name).toLowerCase().replace(/\s+/g, '-')}`,
      name,
      display_name: name,
    }))
  }, [rawExpenses])

  const expenses = useMemo(() => {
    const base = searchTerm.trim()
      ? rawExpenses.filter((item) => {
          const term = searchTerm.toLowerCase().trim()
          return (
            item.description?.toLowerCase().includes(term) ||
            item.vendor?.toLowerCase().includes(term) ||
            item.category?.toLowerCase().includes(term) ||
            item.subcategory?.toLowerCase().includes(term)
          )
        })
      : rawExpenses

    if (typeof limit === 'number' && limit > 0) {
      return base.slice(0, limit)
    }

    return base
  }, [limit, rawExpenses, searchTerm])
  const stats = statsApi.data?.data ?? null
  const alerts = alertsApi.data?.data ?? null
  const error = listApi.error ?? statsApi.error ?? alertsApi.error

  const { refresh: refreshList, mutate: changeList } = listApi
  const { refresh: refreshStats } = statsApi
  const { refresh: refreshAlerts } = alertsApi
  const refresh = useCallback(async () => {
    // The answers kept for other filters do not have the last change
    const shown: unknown[] = [listEndpoint, statsEndpoint, alertsEndpoint]
    await mutateCache(
      (key) => typeof key === 'string' && key.startsWith(EXPENSE_ADDRESS) && !shown.includes(key),
      undefined,
      { revalidate: false }
    )
    await Promise.all([refreshList(), refreshStats(), refreshAlerts()])
  }, [alertsEndpoint, listEndpoint, mutateCache, refreshAlerts, refreshList, refreshStats, statsEndpoint])

  const updateFilters = useCallback((updates: Partial<ExpenseFilters>) => {
    setFiltersState((prev) => {
      const next: ExpenseFilters = { ...prev, ...updates }
      const clean: ExpenseFilters = {}
      for (const [key, value] of Object.entries(next)) {
        if (value === undefined || value === null || value === '') continue
        ;(clean as Record<string, unknown>)[key] = value
      }
      return clean
    })
  }, [])

  const resetFilters = useCallback(() => {
    setFiltersState({})
  }, [])

  const handleRequest = useCallback(async (method: 'POST' | 'PUT' | 'DELETE', endpoint: string, body?: unknown) => {
    const response = await fetch(endpoint, {
      method,
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    }).catch(() => null)

    if (!response) throw new NoConnection()

    const payload = await response.json().catch(() => null)
    if (!response.ok) {
      if (response.status === 401) throw new Error(tSession('sessionError'))
      // Only these answers bring a text written for the person. Without one, each action shows its own.
      const explained = [400, 404, 409].includes(response.status)
      throw new Error((explained && payload?.error) || '')
    }

    return payload
  }, [tSession])

  /** The change is stored, so it is shown at once and the person does not wait while everything is read again */
  const showChange = useCallback((change: (rows: ExpenseWithRelations[]) => ExpenseWithRelations[]) => {
    void changeList((list) => list && { ...list, data: change(list.data) }, { revalidate: false })
    void refresh()
  }, [changeList, refresh])

  const announceSaved = useCallback((message: string, saved?: ExpenseWithRelations) => {
    showChange((rows) => (saved ? withSavedExpense(rows, saved, filters) : rows))
    if (!saved || matchesExpenseFilters(saved, filters)) {
      toast.success(message)
      return
    }
    // It does not appear in the list, which looks as if it had not been saved
    toast.success(message, {
      description: t('messages.hiddenByFilters'),
      action: { label: t('filters.reset'), onClick: resetFilters },
      duration: 10000,
    })
  }, [filters, resetFilters, showChange, t])

  const announceFailure = useCallback((error: unknown, message: string) => {
    if (error instanceof NoConnection) toast.error(message, { description: t('messages.noConnection') })
    else toast.error((error as Error).message || message)
    // The change may have arrived without its answer, and then the list on screen is no longer true
    void refresh()
  }, [refresh, t])

  /** With the id of the form, the server recognises an expense that it saved and whose answer never arrived */
  const createExpense = useCallback(
    async (data: ExpenseFormData, newId?: string): Promise<boolean> => {
      const activeClinicId = effectiveClinicId ?? getClientClinicId()
      if (!activeClinicId) {
        toast.error(t('messages.noClinic'))
        return false
      }

      setIsSubmitting(true)
      try {
        const answer = await handleRequest('POST', `/api/expenses?clinicId=${encodeURIComponent(activeClinicId)}`, {
          ...data,
          id: newId,
          clinic_id: activeClinicId,
        })
        announceSaved(t('messages.createSuccess', { entity: t('entity') }), answer?.data)
        return true
      } catch (error) {
        announceFailure(error, t('messages.createError', { entity: t('entity') }))
        return false
      } finally {
        setIsSubmitting(false)
      }
    },
    [announceFailure, announceSaved, effectiveClinicId, handleRequest, t]
  )

  const updateExpense = useCallback(
    async (id: string, data: Partial<ExpenseFormData>): Promise<boolean> => {
      const activeClinicId = effectiveClinicId ?? getClientClinicId()
      if (!activeClinicId) {
        toast.error(t('messages.noClinic'))
        return false
      }

      setIsSubmitting(true)
      try {
        // JSON leaves out undefined and the server keeps what it does not receive,
        // so a field that the person cleared travels as null
        const body = Object.fromEntries(Object.entries(data).map(([key, value]) => [key, value ?? null]))
        const answer = await handleRequest('PUT', `/api/expenses/${id}?clinicId=${encodeURIComponent(activeClinicId)}`, body)
        announceSaved(t('messages.updateSuccess', { entity: t('entity') }), answer?.data)
        return true
      } catch (error) {
        announceFailure(error, t('messages.updateError', { entity: t('entity') }))
        return false
      } finally {
        setIsSubmitting(false)
      }
    },
    [announceFailure, announceSaved, effectiveClinicId, handleRequest, t]
  )

  const deleteExpense = useCallback(
    async (id: string): Promise<boolean> => {
      const activeClinicId = effectiveClinicId ?? getClientClinicId()
      if (!activeClinicId) {
        toast.error(t('messages.noClinic'))
        return false
      }

      try {
        await handleRequest('DELETE', `/api/expenses/${id}?clinicId=${encodeURIComponent(activeClinicId)}`)
        showChange((rows) => rows.filter((row) => row.id !== id))
        toast.success(t('messages.deleteSuccess', { entity: t('entity') }))
        return true
      } catch (error) {
        announceFailure(error, t('messages.deleteError', { entity: t('entity') }))
        return false
      }
    },
    [announceFailure, effectiveClinicId, handleRequest, showChange, t]
  )

  const list = readState(listApi, listEndpoint)
  const statsState = readState(statsApi, statsEndpoint)
  const alertsState = readState(alertsApi, alertsEndpoint)
  // What is on screen came from an earlier reading and the last one failed
  const outdated = [listApi, statsApi, alertsApi].some((api) => Boolean(api.data && api.error) && !api.isValidating)

  return {
    expenses,
    filters,
    error,
    stats,
    alerts,
    categories,
    searchTerm,
    setSearchTerm,
    loading: list.loading || statsState.loading || alertsState.loading,
    listLoading: list.loading,
    listFailed: list.failed,
    statsLoading: statsState.loading,
    statsFailed: statsState.failed,
    alertsLoading: alertsState.loading,
    alertsFailed: alertsState.failed,
    outdated,
    isSubmitting,
    updateFilters,
    setFilters: updateFilters,
    resetFilters,
    refresh,
    createExpense,
    updateExpense,
    deleteExpense,
    clinicId: effectiveClinicId,
    hasData: expenses.length > 0,
    totalCount: expenses.length,
  }
}
