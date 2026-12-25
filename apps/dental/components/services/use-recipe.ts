'use client'

import { useCallback, useEffect, useState } from 'react'
import { useClinicApi, type ApiResult } from './call-api'
import { foldText, type CatalogSupply } from './quick-service'
import { useNewSupplyForm, type NewSupply } from './use-new-supply-form'

/** Supplies of the clinic and how much of each one the new service uses. */
export function useRecipe() {
  const callApi = useClinicApi()
  /** Undefined while it is being read */
  const [catalog, setCatalog] = useState<ApiResult<CatalogSupply[]>>()
  /** What was typed for each chosen supply, by its id. A supply stays chosen until it is removed. */
  const [quantities, setQuantities] = useState<Record<string, string>>({})
  const newSupply = useNewSupplyForm()

  const reload = useCallback(async () => {
    setCatalog(undefined)
    setCatalog(await callApi<CatalogSupply[]>('/api/supplies'))
  }, [callApi])

  useEffect(() => {
    void reload()
  }, [reload])

  const setQuantity = useCallback((id: string, typed: string) => setQuantities((now) => ({ ...now, [id]: typed })), [])

  const removeLine = useCallback(
    (id: string) => setQuantities((now) => Object.fromEntries(Object.entries(now).filter(([chosen]) => chosen !== id))),
    []
  )

  const changeCatalog = useCallback(
    (change: (supplies: CatalogSupply[]) => CatalogSupply[]) =>
      setCatalog((now) => (now?.ok ? { ok: true, data: change(now.data) } : now)),
    []
  )

  const addLine = (id: string) => setQuantities((now) => ({ ...now, [id]: now[id] || '1' }))

  /** Puts a new supply in the clinic and in the recipe. One with the same name is used as it is stored. */
  const createSupply = async (input: NewSupply): Promise<ApiResult<{ existed: boolean }>> => {
    const addStored = (read = catalog) => {
      const existing = read?.ok && read.data.find(({ name }) => foldText(name) === foldText(input.name))
      if (existing) addLine(existing.id)
      return Boolean(existing)
    }
    if (addStored()) return { ok: true, data: { existed: true } }
    const result = await callApi<CatalogSupply>('/api/supplies', 'POST', { ...input, category: 'insumo' })
    if (!result.ok) {
      // This list does not have the one that was stored when its answer got lost, or from another device
      const now = result.status === 409 ? await callApi<CatalogSupply[]>('/api/supplies') : undefined
      if (!now || !addStored(now)) return result
      setCatalog(now)
      return { ok: true, data: { existed: true } }
    }
    changeCatalog((supplies) => [result.data, ...supplies])
    addLine(result.data.id)
    return { ok: true, data: { existed: false } }
  }

  const deleteSupply = useCallback(
    async (id: string) => {
      const result = await callApi(`/api/supplies/${id}`, 'DELETE')
      // Somebody else may have deleted it before
      if (!result.ok && result.status !== 404) return result
      changeCatalog((supplies) => supplies.filter((supply) => supply.id !== id))
      removeLine(id)
      return result
    },
    [callApi, changeCatalog, removeLine]
  )

  return { catalog, quantities, newSupply, reload, setQuantity, removeLine, createSupply, deleteSupply }
}

export type Recipe = ReturnType<typeof useRecipe>
