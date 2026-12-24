import { getLocale, getTranslations } from 'next-intl/server'
import { z } from 'zod'
import type { Permission } from '@/lib/permissions'
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import { ownNames } from './category-names'

export type CategoryRecord = Record<string, any>

// A request names the type in plural and a row stores it in singular
const ENTITY_TYPES: Record<string, string> = {
  services: 'service',
  supplies: 'supply',
  expenses: 'expense',
  assets: 'asset',
  fixed_costs: 'fixed_cost',
}

// Tables that keep the category of each row as text
const REFERENCE_TABLES: Record<string, string> = {
  service: 'services',
  supply: 'supplies',
  expense: 'expenses',
  asset: 'assets',
  fixed_cost: 'fixed_costs',
}

// Services and supplies have always received the key of the general category, and the others its name
const KEEPS_GENERAL_KEY = ['service', 'supply']

// Texts with the names of the categories that come with Laralis. The rows keep them in Spanish
const NAME_TEXTS: Record<string, string> = {
  service: 'services.categories',
  supply: 'supplies.categories',
  expense: 'expenses.categories',
  asset: 'assets.categories',
  fixed_cost: 'fixedCosts.categories',
}

export const entityTypeOf = (type: string | null) => (type ? ENTITY_TYPES[type] ?? type : null)
const isKnownType = (type: string) => Object.values(ENTITY_TYPES).includes(entityTypeOf(type) ?? '')

export function categoryPermission(type: string | null, mode: 'view' | 'edit'): Permission {
  switch (entityTypeOf(type)) {
    case 'service':
      return `services.${mode}`
    case 'supply':
      return `supplies.${mode}`
    case 'expense':
      return `expenses.${mode}`
    case 'fixed_cost':
      return `fixed_costs.${mode}`
    case 'asset':
      return `assets.${mode}`
    default:
      return `settings.${mode}`
  }
}

export const codeFromName = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')

const nameSchema = z.object({
  name: z.string({ required_error: 'name', invalid_type_error: 'name' }).trim().min(1, 'name').max(100, 'name_long'),
})

/** The clean name of the request, or the key of the text that says what is wrong with it. */
export function readName(body: unknown): { name: string } | { problem: string } {
  const parsed = nameSchema.safeParse(body)
  return parsed.success ? parsed.data : { problem: parsed.error.issues[0].message }
}

export const shownName = (category: CategoryRecord) => String(category.display_name || category.name || '')

const comparable = (name: unknown) => codeFromName(String(name ?? '')) || String(name ?? '').trim().toLowerCase()

const listTypes = (clinicId: string) =>
  listConvexDocumentsByClinic('category_types', clinicId).catch(() => []) as Promise<CategoryRecord[]>

/** A clinic sees its own categories and the ones that come with Laralis, which have no clinic. */
const isVisibleToClinic = (category: CategoryRecord, clinicId: string) =>
  category.clinic_id ? category.clinic_id === clinicId : category.is_system === true

/** The categories of one type that the clinic sees. Without a type, all of them. */
export async function listCategories(clinicId: string, type: string | null, active = true): Promise<CategoryRecord[]> {
  const [rows, types] = await Promise.all([
    listConvexTable('categories') as Promise<CategoryRecord[]>,
    listTypes(clinicId),
  ])
  const typeId = type ? types.find((row) => row.code === type)?.id : null
  const entityType = entityTypeOf(type)
  const visible = rows.filter((row) => isVisibleToClinic(row, clinicId) && row.is_active === active)
  const replaced = new Set(visible.map((row) => row.replaces_id).filter(Boolean))

  return visible
    .filter((row) => !replaced.has(row.id))
    .filter((row) => (typeId ? row.category_type_id === typeId : !entityType || row.entity_type === entityType))
    .sort((a, b) =>
      Number(Boolean(b.is_system)) - Number(Boolean(a.is_system)) ||
      Number(a.display_order || 0) - Number(b.display_order || 0))
}

/** Gives the name that the person reads for a category of Laralis, when it is not the stored one. */
async function translatorOf(type: string | null): Promise<(category: CategoryRecord) => string | undefined> {
  const texts = NAME_TEXTS[entityTypeOf(type) ?? '']
  if (!texts || (await getLocale()) === 'es') return () => undefined
  const t = await getTranslations()
  return (category) => {
    if (category.clinic_id) return undefined
    const key = `${texts}.${codeFromName(String(category.code || category.name || ''))}`
    return t.has(key as never) ? t(key as never) : undefined
  }
}

/**
 * The category that already has this name in the list, compared without accents nor capital letters. It
 * comes with the name that the person reads.
 */
export async function findSameName(clinicId: string, type: string | null, name: string, exceptId?: string) {
  const wanted = comparable(name)
  const [rows, translate] = await Promise.all([listCategories(clinicId, type), translatorOf(type)])
  for (const row of rows.filter(({ id }) => id !== exceptId)) {
    const translated = translate(row)
    if ([row.name, row.display_name, translated].some((known) => known && comparable(known) === wanted)) {
      return translated ? { ...row, display_name: translated } : row
    }
  }
  return undefined
}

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
  return String((await listTypes(clinicId)).find((type) => type.id === category.category_type_id)?.code ?? requestedType)
}

/** Saves a category in the list it was asked from, or returns null when that list does not exist. */
export async function createCategory(clinicId: string, type: string, name: string, extra: CategoryRecord) {
  const typeId = (await listTypes(clinicId)).find((row) => row.code === type)?.id
  if (!typeId && !isKnownType(type)) return null

  const now = new Date().toISOString()
  const code = String(extra.code ?? '').trim() || codeFromName(name)
  const base = { id: crypto.randomUUID(), clinic_id: clinicId, is_system: false, is_active: extra.is_active ?? true }
  const document = typeId
    ? {
        ...base,
        category_type_id: typeId,
        parent_id: extra.parent_id ?? null,
        code,
        name,
        description: extra.description ?? null,
        icon: extra.icon ?? null,
        color: extra.color ?? null,
        display_order: extra.display_order ?? 0,
        metadata: extra.metadata ?? {},
      }
    : { ...base, entity_type: entityTypeOf(type), name: code, display_name: name, display_order: extra.display_order ?? 999 }
  const saved = { ...document, created_at: now, updated_at: now }
  await upsertConvexDocumentByLegacyId('categories', base.id, saved)
  return saved
}

/** It goes before the change of the category: if the signal drops in the middle, the person can repeat it. */
async function moveRows(clinicId: string, type: string, category: CategoryRecord, toName: string) {
  const table = REFERENCE_TABLES[entityTypeOf(type) ?? '']
  if (!table) return
  const names = ownNames(category, await listCategories(clinicId, type))
  const rows = (await listConvexDocumentsByClinic(table, clinicId)) as CategoryRecord[]
  const changes = { category: toName, updated_at: new Date().toISOString() }
  await Promise.all(
    rows
      .filter((row) => names.includes(row.category) && row.category !== toName)
      .map((row) => patchConvexDocumentByLegacyId(table, String(row.id || row.legacyId), changes))
  )
}

export async function renameCategory(clinicId: string, type: string, category: CategoryRecord, name: string) {
  const now = new Date().toISOString()
  const code = codeFromName(name)
  const names = { code, name: category.category_type_id ? name : code, display_name: name, updated_at: now }
  let saved: CategoryRecord = { ...category, ...names }
  await moveRows(clinicId, type, category, name)

  if (!category.clinic_id) {
    // Every clinic shares this one, so the clinic gets its own copy and stops seeing the shared one
    saved = {
      id: crypto.randomUUID(),
      clinic_id: clinicId,
      replaces_id: category.id,
      category_type_id: category.category_type_id ?? null,
      entity_type: entityTypeOf(type),
      ...names,
      is_system: false,
      is_active: true,
      display_order: category.display_order ?? 999,
      metadata: category.metadata ?? {},
      created_at: now,
    }
    await upsertConvexDocumentByLegacyId('categories', saved.id, saved)
  } else {
    await patchConvexDocumentByLegacyId('categories', category.id, names)
  }
  return saved
}

/** The rows that used the category go to the general one. A shared category stays for the other clinics. */
export async function deleteCategory(clinicId: string, type: string, category: CategoryRecord) {
  await moveRows(clinicId, type, category, KEEPS_GENERAL_KEY.includes(entityTypeOf(type) ?? '') ? 'otros' : 'Otros')
  if (category.clinic_id) {
    await patchConvexDocumentByLegacyId('categories', category.id, { is_active: false, updated_at: new Date().toISOString() })
  }
}
