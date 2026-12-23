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
