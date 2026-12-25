import { useState } from 'react'
import type { UseFormReturn } from 'react-hook-form'
import { recipeChanges, recipeTotals, type RecipeChange } from '@/components/pricing/recipe'
import { getJsonNow } from '@/lib/api/browser'
import { storedRecipe, typedRecipe, type EditableService, type RecipeDraftLine } from './service-draft'

type SaveService = (payload: Record<string, unknown>, newId?: string) => Promise<boolean>
type StoredLines = NonNullable<EditableService['service_supplies']>

export interface NamedRecipeChange extends RecipeChange {
  name?: string
}

/** The lines of the window with what somebody else saved. A supply that was also changed here stays as it was typed. */
export function withChangesOfOthers(lines: RecipeDraftLine[], changes: RecipeChange[]): RecipeDraftLine[] {
  const typed = recipeTotals(typedRecipe(lines))
  const taken = changes.filter(({ supply_id, before }) => (typed.get(supply_id) ?? null) === before)
  const replaced = new Set(taken.map(({ supply_id }) => supply_id))
  return [
    ...lines.filter(({ supply_id }) => supply_id && !replaced.has(supply_id)),
    ...taken.flatMap(({ supply_id, now }) => (now === null ? [] : [{ supply_id, quantity: String(now) }])),
  ]
}

/**
 * Two people may have the recipe of the same service open. The API does not save the one that started from an
 * older recipe. Then the window brings what the other person saved, shows it, and the next save starts from it.
 */
export function useRecipeOfOthers<T extends { supplies: RecipeDraftLine[] }>(
  form: UseFormReturn<T>,
  service: EditableService | null,
  onSave: SaveService
) {
  const { getValues, setValue } = form as unknown as UseFormReturn<{ supplies: RecipeDraftLine[] }>
  const [opened, setOpened] = useState(service)
  const [changes, setChanges] = useState<NamedRecipeChange[]>([])

  const save: SaveService = async (payload, newId) => {
    if (!opened || !('supplies' in payload)) return onSave(payload, newId)
    if (await onSave({ ...payload, recipe_before: storedRecipe(opened) }, newId)) return true

    // It says its clinic, because the cookie may be the one of another open tab
    const address = `/api/services/${opened.id}?clinicId=${opened.clinic_id ?? ''}`
    const service_supplies = await getJsonNow<{ data: { supplies: StoredLines } }>(address)
      .then(({ data }) => data.supplies)
      .catch(() => null)
    const now = service_supplies && { ...opened, service_supplies }
    const different = now ? recipeChanges(storedRecipe(opened), storedRecipe(now)) : []
    if (!now || different.length === 0) return false

    const lines = [...(opened.service_supplies ?? []), ...now.service_supplies]
    const nameOf = (id: string) => lines.find(({ supply_id, supplies }) => supply_id === id && supplies)?.supplies?.name
    setChanges(different.map((change) => ({ ...change, name: nameOf(change.supply_id) })))
    setValue('supplies', withChangesOfOthers(getValues('supplies'), different))
    setOpened(now)
    return false
  }

  return { opened, changes, save }
}
