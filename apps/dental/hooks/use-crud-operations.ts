'use client'

import { useEffect } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { entityLabel, useSwrCrud } from './use-swr-crud'

interface CrudConfig<T> {
  endpoint: string
  entityName: string
  includeClinicId?: boolean
  searchParam?: string
  /** Fixed parameters of every GET request */
  staticParams?: Record<string, string>
  transformData?: (data: any) => T
}

/**
 * useSwrCrud with the names of the screens that use this one. They do not show `error`, so the reason
 * why a list is empty is said here.
 */
export function useCrudOperations<T extends { id: string; name?: string }>(config: CrudConfig<T>) {
  const t = useTranslations()
  const crud = useSwrCrud<T>(config)
  const { endpoint, entityName } = config

  useEffect(() => {
    if (!crud.error) return
    const message = t('common.loadError', { entity: entityLabel(entityName, t) })
    toast.error(message, { id: `load:${endpoint}`, description: crud.error })
  }, [crud.error, endpoint, entityName, t])

  return { ...crud, fetchItems: crud.refresh }
}
