import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'

export type SupplyRecord = Record<string, any>

const recordId = (row: SupplyRecord) => String(row.id || row.legacyId || '')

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
