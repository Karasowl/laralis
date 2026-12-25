'use client'

import { useCallback, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { useSwrApi } from '@/hooks/use-swr-api'
import { formatCurrency } from '@/lib/money'
import type { RecipeDraftLine, SupplyPrices } from './service-draft'

export interface ListedSupply {
  id: string
  name: string
  price_cents?: number
  portions?: number
  cost_per_portion_cents?: number
}

/** A supply in the selector of a recipe. Its label also has the cost. */
export interface SupplyOption {
  value: string
  name: string
  label: string
}

interface ServiceWithRecipe {
  service_supplies?: Array<{ supplies?: ListedSupply | null }>
}

const NONE: ListedSupply[] = []

/** An empty list only means that the clinic has no supplies when it is neither loading nor failed. */
export interface ClinicSupplies {
  supplies: ListedSupply[]
  loading: boolean
  loadFailed: boolean
  retry: () => Promise<void>
}

/** Supplies of the clinic. Whoever only looks at the services may not have access to them, so they are not asked for. */
export function useClinicSupplies(clinicId: string | undefined, enabled: boolean): ClinicSupplies {
  const address = enabled && clinicId ? `/api/supplies?clinicId=${encodeURIComponent(clinicId)}` : null
  const { data, error, refresh } = useSwrApi<{ data: ListedSupply[] }>(address, {
    revalidateOnFocus: true,
    keepPreviousData: false, // The ones of the previous clinic are not for this one
  })
  const [retrying, setRetrying] = useState(false)

  const retry = useCallback(async () => {
    setRetrying(true)
    await refresh()
    setRetrying(false)
  }, [refresh])

  // The app also tries again by itself. The notice stays meanwhile, so it does not come and go
  const loadFailed = !data && Boolean(error) && !retrying
  return {
    supplies: Array.isArray(data?.data) ? data.data : NONE,
    loading: enabled && !data && !loadFailed,
    loadFailed,
    retry,
  }
}

/** What one portion costs, or null when the supply does not say how many it holds: that is not a cost of zero. */
export function portionCostCents({ cost_per_portion_cents, price_cents, portions }: ListedSupply): number | null {
  if (cost_per_portion_cents) return cost_per_portion_cents
  return portions ? Math.round((price_cents ?? 0) / portions) : null
}

/** Supplies that a recipe can use: the ones of the clinic, and the ones the service already has. */
export function useRecipeSupplies(supplies: ListedSupply[], service?: ServiceWithRecipe | null) {
  const t = useTranslations('services')

  return useMemo(() => {
    const known = new Map<string, ListedSupply>()
    for (const line of service?.service_supplies ?? []) if (line.supplies) known.set(line.supplies.id, line.supplies)
    for (const supply of supplies) known.set(supply.id, supply)

    const prices: SupplyPrices = known
    const options: SupplyOption[] = Array.from(known.values(), (supply) => {
      const cost = portionCostCents(supply)
      return {
        value: supply.id,
        name: supply.name,
        label: `${supply.name} - ${cost === null ? t('unknown_cost') : t('cost_of_one_portion', { cost: formatCurrency(cost) })}`,
      }
    })
    return { prices, options }
  }, [supplies, service, t])
}

/** State of the dialog that adds several supplies at once to the "supplies" field of a form. */
export function useSeveralSupplies<T extends FieldValues & { supplies: RecipeDraftLine[] }>(form: UseFormReturn<T>) {
  const [open, setOpen] = useState(false)
  const { getValues, setValue } = form as unknown as UseFormReturn<{ supplies: RecipeDraftLine[] }>

  const add = useCallback((ids: string[]) => {
    const lines = getValues('supplies').filter((line) => line.supply_id)
    setValue('supplies', [...lines, ...ids.map((supply_id) => ({ supply_id, quantity: '1' }))], { shouldDirty: true })
  }, [getValues, setValue])

  return { open, setOpen, add }
}
