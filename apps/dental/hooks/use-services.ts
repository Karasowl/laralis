'use client'

import { useCallback } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { reloadOnFailure } from '@/app/assets/use-dialog-save'
import { hasDiscount, hasOwnDiscount } from '@/app/services/components/service-row'
import type { DiscountType } from '@/components/pricing/service-price'
import { useSwrCrud } from './use-swr-crud'

export interface Service {
  id: string
  clinic_id: string
  name: string
  description?: string | null
  category?: string | null
  family_name?: string | null
  is_active?: boolean | null
  est_minutes: number
  margin_pct?: number | null
  /** Price before the discount */
  original_price_cents?: number | null
  /** What the patient pays, with the discount taken off */
  price_cents: number
  discount_type?: DiscountType | null
  discount_value?: number | string | null
  discount_reason?: string | null
  discount_is_general?: boolean | null
  /** Costs of today, worked out by the API */
  fixed_cost_cents: number
  variable_cost_cents: number
  total_cost_cents: number
  service_supplies?: Array<{ supply_id: string; qty: number; supplies?: any }>
  created_at: string
  updated_at: string
}

export interface ServiceDiscount {
  type: DiscountType
  value: number
  reason?: string
}

interface UseServicesOptions {
  clinicId?: string
}

const DISCOUNTS_AT_ONCE = 5
const NAMES_SHOWN = 3

const discountFields = (discount: ServiceDiscount) => ({
  discount_type: discount.type,
  discount_value: discount.value,
  discount_reason: discount.reason || null,
})

export function useServices(_options: UseServicesOptions = {}) {
  const t = useTranslations('services')

  // Use SWR-based CRUD operations with caching
  const { items, response, loading, isValidating, refresh, handleCreate, handleUpdate, handleDelete } = useSwrCrud<Service>({
    endpoint: '/api/services',
    entityName: t('entities.service'),
    includeClinicId: true,
    revalidateOnFocus: true,
  })

  const createService = useCallback(
    (service: Record<string, unknown>) => reloadOnFailure(handleCreate(service), refresh),
    [handleCreate, refresh]
  )
  // Each service says its clinic, because the cookie may be the one of another open tab
  const updateService = useCallback(
    (service: Service, changes: Record<string, unknown>) =>
      reloadOnFailure(handleUpdate(service.id, { ...changes, clinic_id: service.clinic_id }), refresh),
    [handleUpdate, refresh]
  )
  const deleteService = useCallback(
    (service: Service) => reloadOnFailure(handleDelete(`${service.id}?clinicId=${service.clinic_id}`), refresh),
    [handleDelete, refresh]
  )

  const applyDiscount = useCallback(
    (service: Service, discount: ServiceDiscount) => updateService(service, discountFields(discount)),
    [updateService]
  )

  /**
   * Puts the discount in every service without one of its own, or takes off all the ones there are.
   * Returns true when it was saved in all of them. Trying again is safe.
   */
  const applyDiscountToAll = useCallback(async (all: Service[], discount: ServiceDiscount): Promise<boolean> => {
    // The same ones that the window counts
    const isRemoval = discount.type === 'none'
    const services = all.filter((service) =>
      service.is_active !== false && (isRemoval ? hasDiscount(service) : !hasOwnDiscount(service))
    )
    const fields = { ...discountFields(discount), ...(!isRemoval && { discount_is_general: true }) }
    const failed: Service[] = []
    for (let start = 0; start < services.length; start += DISCOUNTS_AT_ONCE) {
      await Promise.all(services.slice(start, start + DISCOUNTS_AT_ONCE).map(async (service) => {
        const response = await fetch(`/api/services/${service.id}`, {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify({ ...fields, clinic_id: service.clinic_id }),
        }).catch(() => null)
        if (!response?.ok) failed.push(service)
      }))
    }
    await refresh()

    if (failed.length === 0) {
      toast.success(t('discount_applied', { count: services.length }))
      return true
    }
    const names = failed.slice(0, NAMES_SHOWN).map((service) => service.name).join(', ')
    toast.error(t('errors.discount_some', { count: failed.length, names: failed.length > NAMES_SHOWN ? `${names}...` : names }))
    return false
  }, [refresh, t])

  return {
    services: items,
    loading,
    loadFailed: !loading && response === undefined,
    isValidating, // NEW: Shows background revalidation

    fetchServices: refresh, // SWR uses refresh instead of fetchItems
    createService,
    updateService,
    deleteService,
    applyDiscount,
    applyDiscountToAll,
  }
}
