import { idFrom } from '@/app/api/assets/sent-id'
import { recipeChanges, type RecipeEntry } from '@/components/pricing/recipe'
import { recipeCostCents, type RecipeLine } from '@/components/pricing/service-price'
import { calculateTreatmentCost } from '@/lib/calc/variable'
import {
  deleteConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { readFixedCostPerMinuteCents, type ImportedRecord } from './clinic-costs'

export function normalizeConvexRecord(row: ImportedRecord | null | undefined) {
  if (!row) return null
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...rest } = row
  return rest
}

export const recordId = (row: ImportedRecord) => String(row.id || row.legacyId || '')
const serviceIdOf = (row: ImportedRecord) => String(row.service_id ?? row.serviceId ?? '')
const normalizeName = (name: unknown) => String(name ?? '').trim().toLowerCase()

export function byId(rows: ImportedRecord[]) {
  return new Map(
    rows.flatMap((row) => [row.id, row.legacyId].filter(Boolean).map((id) => [String(id), row] as const))
  )
}

/** Imported recipe lines have no clinic, so they are found through their service. */
export async function listRecipeRows(serviceId: string): Promise<ImportedRecord[]> {
  const rows = (await listConvexTable('service_supplies')) as ImportedRecord[]
  return rows.filter((row) => serviceIdOf(row) === serviceId)
}

/** What one service costs today, with nothing stored: the recipe and the minutes at their current price. */
export function costOfService(estMinutes: unknown, costPerMinuteCents: number, recipe: RecipeLine[]) {
  const { fixedCostCents, variableCostCents, baseCostCents } = calculateTreatmentCost(
    Number(estMinutes) || 0,
    costPerMinuteCents,
    recipeCostCents(recipe)
  )
  return { fixed_cost_cents: fixedCostCents, variable_cost_cents: variableCostCents, total_cost_cents: baseCostCents }
}

/** What a service that is not stored yet costs today. */
export async function costOfNewService(clinicId: string, estMinutes: unknown, recipe: RecipeEntry[]): Promise<number> {
  const [costPerMinuteCents, supplies] = await Promise.all([
    readFixedCostPerMinuteCents(clinicId),
    listConvexDocumentsByClinic('supplies', clinicId) as Promise<ImportedRecord[]>,
  ])
  const suppliesById = byId(supplies)
  const lines = recipe.map(({ supply_id, qty }) => ({ qty, supply: suppliesById.get(supply_id) }))
  return costOfService(estMinutes, costPerMinuteCents, lines).total_cost_cents
}

/** Recipe lines of one service together with their supply. */
export async function readRecipeLines(clinicId: string, serviceId: string): Promise<RecipeLine[]> {
  const [rows, supplies] = await Promise.all([
    listRecipeRows(serviceId),
    listConvexDocumentsByClinic('supplies', clinicId) as Promise<ImportedRecord[]>,
  ])
  const suppliesById = byId(supplies)
  return rows.map((row) => ({ qty: row.qty, supply: suppliesById.get(String(row.supply_id)) }))
}

export async function listServicesWithCost(clinicId: string, search: string | null) {
  const [costPerMinuteCents, services, recipeRows, supplies] = await Promise.all([
    readFixedCostPerMinuteCents(clinicId),
    listConvexDocumentsByClinic('services', clinicId) as Promise<ImportedRecord[]>,
    listConvexTable('service_supplies') as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('supplies', clinicId) as Promise<ImportedRecord[]>,
  ])
  const suppliesById = byId(supplies)
  const recipes = new Map<string, ImportedRecord[]>()
  for (const row of recipeRows) {
    const serviceId = serviceIdOf(row)
    recipes.set(serviceId, [...(recipes.get(serviceId) ?? []), row])
  }
  const wanted = normalizeName(search)

  return services
    .filter((service) => !wanted || normalizeName(service.name).includes(wanted))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
    .map((service) => {
      const recipe = (recipes.get(recordId(service)) ?? []).map((row) => ({
        ...normalizeConvexRecord(row),
        qty: row.qty,
        supplies: normalizeConvexRecord(suppliesById.get(String(row.supply_id))),
      }))
      return {
        ...normalizeConvexRecord(service),
        service_supplies: recipe,
        ...costOfService(service.est_minutes, costPerMinuteCents, recipe.map(({ qty, supplies: supply }) => ({ qty, supply }))),
      }
    })
}

/** Convex has no unique names, so the routes look for another service with the same one. */
export async function isServiceNameTaken(clinicId: string, name: string, exceptId?: string): Promise<boolean> {
  const services = (await listConvexDocumentsByClinic('services', clinicId)) as ImportedRecord[]
  return services.some((service) => recordId(service) !== exceptId && normalizeName(service.name) === normalizeName(name))
}

/** Nothing stops a recipe from pointing to a supply that was deleted or belongs to another clinic. */
export async function hasUnknownSupply(clinicId: string, recipe: RecipeEntry[]): Promise<boolean> {
  if (recipe.length === 0) return false
  const supplies = byId((await listConvexDocumentsByClinic('supplies', clinicId)) as ImportedRecord[])
  return recipe.some((line) => !supplies.has(line.supply_id))
}

async function addRecipeRows(clinicId: string, serviceId: string, recipe: RecipeEntry[]) {
  const created_at = new Date().toISOString()
  await Promise.all(
    recipe.map(({ supply_id, qty }) => {
      const id = idFrom(`recipe:${serviceId}:${supply_id}`)
      return upsertConvexDocumentByLegacyId('service_supplies', id, { id, clinic_id: clinicId, service_id: serviceId, supply_id, qty, created_at })
    })
  )
}

export const deleteRecipeRows = (rows: ImportedRecord[]) =>
  Promise.all(rows.map(recordId).filter(Boolean).map((id) => deleteConvexDocumentByLegacyId('service_supplies', id)))

/**
 * Writes only what is different and removes at the end, so a failure halfway never loses the recipe.
 * With `before`, the recipe that the person had in front, it writes nothing and returns false when somebody
 * else changed it meanwhile. Repeating a save whose answer got lost is not a change of somebody else.
 */
export async function replaceRecipe(
  clinicId: string, serviceId: string, recipe: RecipeEntry[], before?: RecipeEntry[]
): Promise<boolean> {
  const rows = await listRecipeRows(serviceId)
  const stored = rows.map((row) => ({ supply_id: String(row.supply_id), qty: Number(row.qty) || 0 }))
  if (before && recipeChanges(before, stored).length > 0 && recipeChanges(recipe, stored).length > 0) return false

  const pending = new Map(recipe.map((line) => [line.supply_id, line]))
  const changed: Array<{ id: string; qty: number }> = []
  const leftOver: ImportedRecord[] = []

  for (const row of rows) {
    const line = pending.get(String(row.supply_id))
    if (!line) {
      leftOver.push(row)
      continue
    }
    pending.delete(line.supply_id)
    if (Number(row.qty) !== line.qty) changed.push({ id: recordId(row), qty: line.qty })
  }

  const updated_at = new Date().toISOString()
  await Promise.all([
    ...changed.map(({ id, qty }) => patchConvexDocumentByLegacyId('service_supplies', id, { qty, updated_at })),
    addRecipeRows(clinicId, serviceId, Array.from(pending.values())),
  ])
  await deleteRecipeRows(leftOver)
  return true
}
