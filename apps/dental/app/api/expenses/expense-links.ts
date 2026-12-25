import { listCategories, shownName } from '@/app/api/categories/category-store'
import { getConvexDocumentByLegacyId } from '@/lib/convex/server'

type ImportedRecord = Record<string, any>

const LINKS = {
  related_supply_id: { table: 'supplies', error: 'expenses.validation.supplyNotFound' },
  related_fixed_cost_id: { table: 'fixed_costs', error: 'expenses.validation.fixedCostNotFound' },
  campaign_id: { table: 'marketing_campaigns', error: 'expenses.validation.campaignNotFound' },
  parent_expense_id: { table: 'expenses', error: 'expenses.validation.expenseNotFound' },
} as const

/** A record of the clinic, null when it does not exist or belongs to another one */
export async function getClinicRecord(
  table: string,
  id: string | null | undefined,
  clinicId: string
): Promise<ImportedRecord | null> {
  if (!id) return null
  const record = await getConvexDocumentByLegacyId(table, id) as ImportedRecord | null
  return record?.clinic_id === clinicId ? record : null
}

/**
 * Convex has no foreign keys, so the route checks that every linked id is of the clinic.
 * Links that the edit does not change are skipped: the record may have been deleted since.
 * Returns the translation key of the first problem.
 */
export async function findLinkError(
  clinicId: string,
  data: ImportedRecord,
  current: ImportedRecord = {}
): Promise<string | null> {
  for (const [field, { table, error }] of Object.entries(LINKS)) {
    if (!data[field] || data[field] === current[field]) continue
    if (!(await getClinicRecord(table, data[field], clinicId))) return error
  }
  return null
}

/**
 * Category of the list that the form shows: the shared ones and the ones the clinic created.
 * The name wins over the id, because the screen sends a new name with the id it had before.
 * Returns null when the category does not exist.
 */
export async function resolveCategory(clinicId: string, data: ImportedRecord, current: ImportedRecord = {}) {
  const name = data.category?.trim().toLowerCase()
  if (!name && !data.category_id) return {}
  // Its category may have been deleted since, and the rest of the expense can still be edited
  if (name ? data.category === current.category : data.category_id === current.category_id) {
    return { category: current.category, category_id: current.category_id ?? null }
  }

  // Some clinics keep their categories under a type of their own, the shared ones only say 'expense'
  const lists = await Promise.all(['expenses', 'expense'].map((type) => listCategories(clinicId, type)))
  const found = lists.flat()
    .filter((row) => !row.parent_id)
    .find((row) => name
      ? [row.display_name, row.name].some((known) => String(known || '').trim().toLowerCase() === name)
      : row.id === data.category_id)

  return found ? { category: shownName(found), category_id: String(found.id || found.legacyId) } : null
}
