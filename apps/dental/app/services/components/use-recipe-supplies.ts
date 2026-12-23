'use client'

import { useCallback, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import type { FieldValues, UseFormReturn } from 'react-hook-form'
import { formatCurrency } from '@/lib/money'
import type { RecipeDraftLine, SupplyPrices } from './service-draft'

interface ListedSupply {
  id: string
  name: string
  price_cents?: number
  portions?: number
  cost_per_portion_cents?: number
}

interface ServiceWithRecipe {
  service_supplies?: Array<{ supplies?: ListedSupply | null }>
}

/** Supplies that a recipe can use: the ones of the clinic, and the ones the service already has. */
export function useRecipeSupplies(supplies: ListedSupply[], service?: ServiceWithRecipe | null) {
  const t = useTranslations('services')

  return useMemo(() => {
    const known = new Map<string, ListedSupply>()
    for (const line of service?.service_supplies ?? []) if (line.supplies) known.set(line.supplies.id, line.supplies)
    for (const supply of supplies) known.set(supply.id, supply)

    const prices: SupplyPrices = known
    const options = Array.from(known.values(), (supply) => {
      const cost = supply.cost_per_portion_cents ?? (supply.portions ? Math.round((supply.price_cents ?? 0) / supply.portions) : null)
      return { value: supply.id, label: `${supply.name} - ${cost === null ? t('unknown_cost') : formatCurrency(cost)}` }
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
