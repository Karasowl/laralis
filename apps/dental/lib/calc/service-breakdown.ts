/**
 * Income of the period by service, for the pie chart of the dashboard. The slices add
 * up to the income card: a treatment without a service has its own slice.
 */
import { collectedRevenueCents, completedBilledRevenueCents, type RevenueTreatment } from './metrics'
import { treatmentCostCents, type CostedTreatment } from './treatment-cost'

export interface ServiceSlice {
  name: string
  /** Income collected, in cents. It is the size of the slice. */
  value: number
  /** Billed income minus materials and time, in cents. */
  profit: number
  /** Completed treatments that were not refunded. */
  count: number
  category: string | null
}

type BreakdownTreatment = RevenueTreatment & CostedTreatment & { service_id?: string | null }

interface BreakdownService {
  id: string
  name?: string | null
  category?: string | null
}

export function buildServiceBreakdown(
  treatments: BreakdownTreatment[],
  services: BreakdownService[],
  unknownServiceName: string
): ServiceSlice[] {
  const servicesById = new Map(services.map(service => [String(service.id), service]))
  const slices = new Map<string, ServiceSlice>()

  for (const treatment of treatments) {
    if (treatment.status !== 'completed') continue
    const service = treatment.service_id ? servicesById.get(String(treatment.service_id)) : undefined
    const key = service ? String(service.id) : 'unknown'
    const slice = slices.get(key) ?? {
      name: service?.name || unknownServiceName,
      value: 0,
      profit: 0,
      count: 0,
      category: service?.category || null,
    }
    slice.value += collectedRevenueCents(treatment)
    slice.profit += completedBilledRevenueCents(treatment) - treatmentCostCents(treatment)
    slice.count += treatment.is_refunded === true ? 0 : 1
    slices.set(key, slice)
  }

  return Array.from(slices.values())
    .filter(slice => slice.value > 0)
    .sort((a, b) => b.value - a.value)
}
