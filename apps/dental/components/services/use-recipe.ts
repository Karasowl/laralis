'use client'

import { useCallback, useEffect, useState } from 'react'
import { callApi, type ApiResult } from './call-api'
import type { CatalogSupply } from './quick-service'

/** Supplies of the clinic and how much of each one the new service uses. */
export function useRecipe() {
  /** Undefined while it is being read */
  const [catalog, setCatalog] = useState<ApiResult<CatalogSupply[]>>()
  /** What was typed for each chosen supply, by its id. A supply stays chosen until it is removed. */
  const [quantities, setQuantities] = useState<Record<string, string>>({})

  const reload = useCallback(async () => {
    setCatalog(undefined)
    setCatalog(await callApi<CatalogSupply[]>('/api/supplies'))
  }, [])

  useEffect(() => {
    void reload()
  }, [reload])

  const setQuantity = useCallback((id: string, typed: string) => setQuantities((now) => ({ ...now, [id]: typed })), [])

  const removeLine = useCallback(
    (id: string) => setQuantities((now) => Object.fromEntries(Object.entries(now).filter(([chosen]) => chosen !== id))),
    []
  )

  /** Puts a supply in the recipe, and in the catalog when it is new. */
  const addSupply = useCallback((supply: CatalogSupply) => {
    setCatalog((now) => (now?.ok && !now.data.some(({ id }) => id === supply.id) ? { ok: true, data: [supply, ...now.data] } : now))
    setQuantities((now) => ({ ...now, [supply.id]: now[supply.id] || '1' }))
  }, [])

  const deleteSupply = useCallback(
    async (id: string) => {
      const result = await callApi(`/api/supplies/${id}`, 'DELETE')
      // Somebody else may have deleted it before
      if (!result.ok && result.status !== 404) return result
      setCatalog((now) => (now?.ok ? { ok: true, data: now.data.filter((supply) => supply.id !== id) } : now))
      removeLine(id)
      return result
    },
    [removeLine]
  )

  return { catalog, quantities, reload, setQuantity, removeLine, addSupply, deleteSupply }
}

export type Recipe = ReturnType<typeof useRecipe>
