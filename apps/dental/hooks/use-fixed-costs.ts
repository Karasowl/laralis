'use client'

import { useMemo } from 'react'
import { useTranslations } from 'next-intl'
import type { AssetsSummary } from '@/app/api/assets/asset-record'
import { reloadOnFailure } from '@/app/assets/use-dialog-save'
import type { PreviousAmount } from '@/lib/calc/fixed-costs'
import type { FixedCostFrequency } from '@/lib/types'
import { useSwrApi } from './use-swr-api'
import { useSwrCrud } from './use-swr-crud'

export interface FixedCost {
  id: string
  clinic_id: string
  category: string
  concept: string
  /** What the cost represents in a month, whatever the way it is paid */
  amount_cents: number
  /** How it is paid, as the person wrote it. What was saved before does not have it */
  frequency?: FixedCostFrequency | null
  payment_cents?: number | null
  /** YYYY-MM since when it costs that. Without it, since always */
  effective_from?: string | null
  previous_amounts?: PreviousAmount[] | null
  created_at: string
  updated_at: string
}

/** What the window sends. The amount is the one of each payment, and the API works out the month. */
export interface FixedCostChanges {
  category: string
  concept: string
  amount_cents: number
  frequency: FixedCostFrequency
  effective_from: string | null
}

interface UseFixedCostsOptions {
  clinicId?: string
  /** Also reads the monthly depreciation of the assets, which is part of the total */
  withAssets?: boolean
}

export function useFixedCosts({ clinicId, withAssets = false }: UseFixedCostsOptions = {}) {
  const t = useTranslations('fixedCosts')
  const crud = useSwrCrud<FixedCost>({
    endpoint: '/api/fixed-costs',
    entityName: t('entity'),
    includeClinicId: true,
  })
  const assetsUrl = withAssets && clinicId ? `/api/assets/summary?clinicId=${clinicId}` : null
  // It is read again whenever the list is, so the total never adds new costs to an old depreciation
  const assetsApi = useSwrApi<{ data: AssetsSummary }>(assetsUrl, { keepPreviousData: false })

  // After changing clinic the list still holds the previous one until the new one arrives
  const fixedCosts = useMemo(
    () => (clinicId ? crud.items.filter((cost) => cost.clinic_id === clinicId) : crud.items),
    [crud.items, clinicId]
  )
  const assets = assetsApi.error ? null : assetsApi.data?.data ?? null
  // Only the first time. A refresh in the background keeps the list on the screen.
  const loading = crud.loading && fixedCosts.length === 0
  const failed = !crud.loading && crud.response === undefined

  const summary = useMemo(() => {
    const manualCents = loading || failed
      ? null
      : fixedCosts.reduce((sum, cost) => sum + cost.amount_cents, 0)
    const depreciationCents = assets?.monthly_depreciation_cents ?? null

    return {
      manualCents,
      manualCount: fixedCosts.length,
      depreciationCents,
      assetCount: assets?.asset_count ?? 0,
      depreciationFailed: Boolean(assetsApi.error),
      // Without one of the parts the total would be a wrong number, so it stays unknown
      totalCents: manualCents === null || depreciationCents === null ? null : manualCents + depreciationCents,
    }
  }, [loading, failed, fixedCosts, assets, assetsApi.error])

  return {
    fixedCosts,
    loading,
    failed,
    summary,
    createFixedCost: (changes: Partial<FixedCostChanges>, newId?: string) =>
      reloadOnFailure(crud.handleCreate({ ...changes, id: newId }), crud.refresh),
    // The cost says its clinic, because the cookie may be the one of another open tab
    updateFixedCost: (cost: FixedCost, changes: Partial<FixedCostChanges>) =>
      reloadOnFailure(crud.handleUpdate(cost.id, { ...changes, clinic_id: cost.clinic_id }), crud.refresh),
    deleteFixedCost: (cost: FixedCost) =>
      reloadOnFailure(crud.handleDelete(`${cost.id}?clinicId=${cost.clinic_id}`), crud.refresh),
    /** Reads again the list, and the depreciation when it could not be read */
    retry: () => {
      void crud.refresh()
      if (assetsApi.error) void assetsApi.refresh()
    },
  }
}
