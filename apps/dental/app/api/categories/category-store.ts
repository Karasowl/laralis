import type { Permission } from '@/lib/permissions'
import { getConvexDocumentByLegacyId, listConvexDocumentsByClinic } from '@/lib/convex/server'

export type CategoryRecord = Record<string, any>

// A request names the type in plural and a row stores it in singular
const ENTITY_TYPES: Record<string, string> = {
  services: 'service',
  supplies: 'supply',
  expenses: 'expense',
  assets: 'asset',
}

export const entityTypeOf = (type: string | null) => (type ? ENTITY_TYPES[type] ?? type : null)

export function categoryPermission(type: string | null, mode: 'view' | 'edit'): Permission {
  switch (entityTypeOf(type)) {
    case 'service':
      return `services.${mode}`
    case 'supply':
      return `supplies.${mode}`
    case 'expense':
    case 'fixed_cost':
      return `expenses.${mode}`
    case 'asset':
      return `assets.${mode}`
    default:
      return `settings.${mode}`
  }
}

/** A clinic sees its own categories and the ones that come with Laralis, which have no clinic. */
export const isVisibleToClinic = (category: CategoryRecord, clinicId: string) =>
  category.clinic_id ? category.clinic_id === clinicId : category.is_system === true

/** The category, or null when it belongs to another clinic. */
export async function findCategory(id: string, clinicId: string): Promise<CategoryRecord | null> {
  const category = (await getConvexDocumentByLegacyId('categories', id)) as CategoryRecord | null
  if (!category || (category.clinic_id && category.clinic_id !== clinicId)) return null
  return category
}

/** The row knows its own type. The one in the address of the request only serves when the row has none. */
export async function categoryTypeOf(category: CategoryRecord, clinicId: string, requestedType: string) {
  if (category.entity_type) return String(category.entity_type)
  if (!category.category_type_id) return requestedType
  const types = (await listConvexDocumentsByClinic('category_types', clinicId).catch(() => [])) as CategoryRecord[]
  return String(types.find((type) => type.id === category.category_type_id)?.code ?? requestedType)
}
