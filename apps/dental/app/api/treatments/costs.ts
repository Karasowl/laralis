import { readFixedCostPerMinuteCents } from '@/app/api/services/clinic-costs'
import { calculateVariableCost } from '@/lib/calc/variable'
import { listConvexDocumentsByClinic, listConvexTable } from '@/lib/convex/server'

type ImportedRecord = Record<string, any>

export interface TreatmentCosts {
  fixedPerMinuteCents: number
  variableCostCents: number
}

/** Materials one treatment uses today, zero when it needs none. Same math the service catalog shows */
export function calculateRecipeCostCents(recipe: ImportedRecord[], supplies: ImportedRecord[]): number {
  const suppliesById = new Map(
    supplies.flatMap((supply) =>
      [supply.id, supply.legacyId].filter(Boolean).map((id) => [String(id), supply] as const)
    )
  )

  return calculateVariableCost(
    recipe.flatMap((row) => {
      const supply = suppliesById.get(String(row.supply_id))
      const quantity = Number(row.qty) || 0
      const portions = Number(supply?.portions) || 0
      if (!supply || quantity <= 0 || portions <= 0) return []
      return [
        {
          supplyId: String(row.supply_id),
          name: String(supply.name ?? ''),
          quantity,
          unitCostCents: (Number(supply.price_cents) || 0) / portions,
        },
      ]
    })
  )
}

/**
 * What a treatment costs the clinic today. It is read here and not taken from the browser,
 * where a tab left open since yesterday still holds yesterday's costs.
 */
export async function loadTreatmentCosts(clinicId: string, serviceId: string): Promise<TreatmentCosts> {
  const [fixedPerMinuteCents, serviceSupplies, supplies] = await Promise.all([
    readFixedCostPerMinuteCents(clinicId),
    listConvexTable('service_supplies') as Promise<ImportedRecord[]>,
    listConvexDocumentsByClinic('supplies', clinicId) as Promise<ImportedRecord[]>,
  ])
  const recipe = serviceSupplies.filter((row) => row.service_id === serviceId)

  return {
    fixedPerMinuteCents,
    variableCostCents: calculateRecipeCostCents(recipe, supplies),
  }
}

/** Record of the numbers a treatment was saved with. Both spellings are in the stored history */
export function buildCostSnapshot({
  costs,
  minutes,
  marginPct,
  priceCents,
}: {
  costs: Pick<TreatmentCosts, 'fixedPerMinuteCents' | 'variableCostCents'>
  minutes: number
  marginPct: number
  priceCents: number
}) {
  const fixedCostCents = Math.round(costs.fixedPerMinuteCents * minutes)

  return {
    fixedPerMinuteCents: costs.fixedPerMinuteCents,
    minutes,
    variableCostCents: costs.variableCostCents,
    marginPct,
    priceCents,
    tariffVersion: 1,
    fixed_cost_cents: fixedCostCents,
    variable_cost_cents: costs.variableCostCents,
    total_cost_cents: fixedCostCents + costs.variableCostCents,
    price_cents: priceCents,
    tariff_version: 1,
  }
}
