import { costPerPortion } from '@/lib/calc/variable'
import {
  getConvexDocumentByLegacyId,
  listConvexDocumentsByClinic,
  listConvexTable,
  patchConvexDocumentByLegacyId,
  upsertConvexDocumentByLegacyId,
} from '@/lib/convex/server'
import type { SupplyChanges, SupplyInput } from './supply-input'

export type SupplyRecord = Record<string, any>

const recordId = (row: SupplyRecord) => String(row.id || row.legacyId || '')

/** Accents, capital letters and repeated spaces make no difference for the person who searches. */
const fold = (text: unknown) =>
  String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

export function presentSupply(row: SupplyRecord): SupplyRecord {
  const { _id, _creationTime, legacyId, legacyTable, convex_created_at, convex_updated_at, convex_snapshot_source, ...supply } = row
  const portions = Number(supply.portions) || 0
  // Imported rows may come without price or portions
  const cost = portions > 0 ? costPerPortion({ price_cents: Number(supply.price_cents) || 0, portions }) : 0
  return { ...supply, cost_per_portion_cents: cost }
}

export async function listSupplies(
  clinicId: string,
  filters: { category?: string | null; search?: string | null; page?: number; limit?: number } = {}
): Promise<SupplyRecord[]> {
  const words = fold(filters.search).split(' ')
  const rows = ((await listConvexDocumentsByClinic('supplies', clinicId)) as SupplyRecord[])
    .filter((row) => !filters.category || row.category === filters.category)
    .filter((row) => words.every((word) => fold(row.name).includes(word)))
    .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
  if (!filters.limit) return rows.map(presentSupply)

  const limit = Math.max(1, filters.limit)
  const start = (Math.max(1, filters.page || 1) - 1) * limit
  return rows.slice(start, start + limit).map(presentSupply)
}

/** The supply, or null when it belongs to another clinic. */
export async function findSupply(id: string, clinicId: string): Promise<SupplyRecord | null> {
  const row = (await getConvexDocumentByLegacyId('supplies', id)) as SupplyRecord | null
  return row && (row.clinic_id === clinicId || row.clinicId === clinicId) ? presentSupply(row) : null
}

/** Convex has no unique names. An edit that keeps its name passes, because old rows may share one. */
export async function isSupplyNameTaken(clinicId: string, name: string, current?: SupplyRecord): Promise<boolean> {
  if (current && fold(current.name) === fold(name)) return false
  const rows = (await listConvexDocumentsByClinic('supplies', clinicId)) as SupplyRecord[]
  return rows.some((row) => fold(row.name) === fold(name))
}

/** Whoever writes how much there is has counted it, also when there is none */
const countedBy = ({ stock_quantity }: SupplyChanges) => (stock_quantity === undefined ? {} : { stock_counted: true })

export async function createSupply(clinicId: string, input: SupplyInput, sentId?: string): Promise<SupplyRecord> {
  const now = new Date().toISOString()
  // The supply of another clinic may have the id that was sent, and it must not be written over
  const isFree = sentId && !(await getConvexDocumentByLegacyId('supplies', sentId))
  const id = isFree ? sentId : crypto.randomUUID()
  // Column defaults Postgres used to apply
  const defaults = { stock_quantity: 0, min_stock_alert: 10 }
  const row = { ...defaults, ...input, ...countedBy(input), id, clinic_id: clinicId, created_at: now, updated_at: now }
  await upsertConvexDocumentByLegacyId('supplies', id, row)
  return presentSupply(row)
}

export async function updateSupply(id: string, current: SupplyRecord, edited: SupplyChanges): Promise<SupplyRecord> {
  const changes = { ...edited, ...countedBy(edited), updated_at: new Date().toISOString() }
  await patchConvexDocumentByLegacyId('supplies', id, changes)
  return presentSupply({ ...current, ...changes })
}

/** Names of the services whose recipe has this supply. Recipes left behind by a deleted service do not count. */
export async function servicesUsingSupply(clinicId: string, supplyId: string): Promise<string[]> {
  const [recipeRows, services] = (await Promise.all([
    listConvexTable('service_supplies'),
    listConvexDocumentsByClinic('services', clinicId),
  ])) as [SupplyRecord[], SupplyRecord[]]
  const serviceIds = new Set(
    recipeRows
      .filter((row) => (row.supply_id ?? row.supplyId) === supplyId)
      .map((row) => String(row.service_id ?? row.serviceId ?? ''))
  )
  return services
    .filter((service) => serviceIds.has(recordId(service)))
    .map((service) => String(service.name || ''))
    .sort((a, b) => a.localeCompare(b))
}
