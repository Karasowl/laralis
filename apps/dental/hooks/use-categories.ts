'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { useWorkspace } from '@/contexts/workspace-context'
import { useSwrApi } from '@/hooks/use-swr-api'

export type CategoryType = 'services' | 'supplies' | 'expenses' | 'assets' | 'fixed_costs'

export interface CategoryRow {
  id?: string
  clinic_id?: string | null
  parent_id?: string | null
  category_type_id?: string | null
  entity_type?: string | null
  code?: string | null
  name?: string | null
  display_name?: string | null
  is_system?: boolean
  is_active?: boolean
}

interface CategoriesResponse {
  /** Each row brings more fields than the ones that the screens use */
  data: Array<CategoryRow & Record<string, unknown>>
}

const NONE: CategoriesResponse['data'] = []

const clinicOfCookie = () =>
  typeof document === 'undefined' ? undefined : document.cookie.match(/(?:^|; )clinicId=([^;]+)/)?.[1]

export function useCategories(type: CategoryType) {
  const t = useTranslations()
  const { currentClinic } = useWorkspace()
  // The cookie only counts at the start. Another tab may move it to another clinic later
  const [firstClinicId] = useState(clinicOfCookie)
  const clinicId = currentClinic?.id ?? firstClinicId
  const query = `type=${type}${clinicId ? `&clinicId=${clinicId}` : ''}`
  // It keeps the list when the signal drops and reads it again when it comes back
  const { data, loading, error, refresh } = useSwrApi<CategoriesResponse>(
    `/api/categories?${query}&active=true`,
    { keepPreviousData: false } // The ones of the previous clinic are not for this one
  )

  /** When the server refuses the change it says why, for example that the name is already taken. */
  const send = async (path: string, init: RequestInit, noAnswer?: string): Promise<boolean> => {
    const response = await fetch(`/api/categories${path}?${query}`, { ...init, credentials: 'include' }).catch(() => null)
    // Also when it failed, because the change may be stored and only its answer got lost
    const reading = refresh()
    if (response?.ok) {
      await reading
      return true
    }
    const reason = (await response?.json().catch(() => null))?.error ?? noAnswer
    if (reason) toast.error(reason)
    return false
  }

  const withBody = (method: string, body: object): RequestInit => ({
    method,
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })

  const createCategory = async (name: string) => {
    const code = String(name)
      .toLowerCase()
      .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, '_')
      .replace(/^_+|_+$/g, '')
    const created = await send('', withBody('POST', { name, code, is_active: true }), t('services.categoryError'))
    if (created) toast.success(t('services.categoryCreated'))
    return created
  }

  const updateCategory = (id: string, name: string) => send(`/${id}`, withBody('PUT', { name }))

  const deleteCategory = (id: string) => send(`/${id}`, { method: 'DELETE' })

  return {
    categories: data?.data ?? NONE,
    loading,
    error,
    refresh,
    createCategory,
    updateCategory,
    deleteCategory,
  }
}

